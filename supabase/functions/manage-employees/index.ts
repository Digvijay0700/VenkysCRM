import { createClient } from "@supabase/supabase-js";

const allowedOrigins = new Set([
  "http://localhost:5173",
  "http://localhost:5174",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:5174",
]);

const corsHeadersFor = (origin: string | null) => ({
  "Access-Control-Allow-Origin": origin && allowedOrigins.has(origin) ? origin : "http://localhost:5173",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
});

const jsonResponse = (
  body: Record<string, unknown>,
  status = 200,
  origin: string | null = null,
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeadersFor(origin), "Content-Type": "application/json" },
  });

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  const corsHeaders = corsHeadersFor(origin);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405, origin);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");

    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
      console.error("Required server configuration is missing.");
      return jsonResponse({ error: "Server configuration error." }, 500, origin);
    }

    const authorization = req.headers.get("Authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return jsonResponse({ error: "Authentication required." }, 401, origin);
    }

    const token = authorization.slice(7);

    const authClient = createClient(supabaseUrl, anonKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const {
      data: { user },
      error: authError,
    } = await authClient.auth.getUser(token);

    if (authError || !user) {
      return jsonResponse({ error: "Invalid login session." }, 401, origin);
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: adminProfile, error: adminError } = await supabase
      .from("profiles")
      .select("role, is_active")
      .eq("id", user.id)
      .single();

    if (
      adminError ||
      adminProfile?.role !== "admin" ||
      adminProfile?.is_active !== true
    ) {
      return jsonResponse({ error: "Active Admin access required." }, 403, origin);
    }

    const body = await req.json();

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return jsonResponse({ error: "Invalid request body." }, 400, origin);
    }

    const { action } = body;

    // PERMANENTLY DELETE A TEAM ACCOUNT
    if (action === "delete") {
      const employeeId =
        typeof body.employee_id === "string" ? body.employee_id : "";

      if (!employeeId) {
        return jsonResponse({ error: "Team account ID is required." }, 400, origin);
      }

      const { data: employee, error: employeeError } = await supabase
        .from("profiles")
        .select("id, email, role")
        .eq("id", employeeId)
        .single();

      if (
        employeeError ||
        !employee ||
        !["employee", "sales"].includes(employee.role)
      ) {
        return jsonResponse({ error: "Team account not found." }, 404, origin);
      }

      const { error: banError } = await supabase.auth.admin.updateUserById(
        employeeId,
        { ban_duration: "876000h" },
      );
      if (banError) {
        console.error("Employee access block before deletion failed:", banError.message);
        return jsonResponse({ error: "Could not block the employee login for deletion." }, 500, origin);
      }

      const { error: prepareError } = await userClient.rpc(
        "admin_prepare_employee_delete",
        { p_employee_id: employeeId },
      );
      if (prepareError) {
        console.error("Employee records could not be prepared for deletion:", prepareError.message);
        await supabase.auth.admin.updateUserById(employeeId, { ban_duration: "none" });
        return jsonResponse({ error: prepareError.message }, 500, origin);
      }

      const { error: deleteError } = await supabase.auth.admin.deleteUser(employeeId);
      if (deleteError) {
        console.error("Employee login deletion failed:", deleteError.message);
        return jsonResponse({
          error: "The account has been disabled and its CRM records transferred, but permanent login deletion failed. Retry Delete Permanently to finish.",
        }, 500, origin);
      }

      await supabase.from("activity_logs").insert({
        user_id: user.id,
        record_type: "employee",
        record_id: employeeId,
        action: "employee_deleted",
        old_values: { email: employee.email, role: employee.role },
      });

      return jsonResponse({
        success: true,
        message: "Team account and login permanently deleted. CRM records were transferred to Admin.",
      }, 200, origin);
    }

    // INVITE EMPLOYEE
    if (action === "invite") {
      const accountRole = body.role === "sales" ? "sales" : body.role === "employee" || body.role == null ? "employee" : null;
      if (!accountRole) {
        return jsonResponse({ error: "Choose Marketing or Sales access." }, 400, origin);
      }
      const fullName =
        typeof body.full_name === "string" ? body.full_name.trim() : "";
      const email =
        typeof body.email === "string"
          ? body.email.trim().toLowerCase()
          : "";

      if (!fullName || fullName.length > 100) {
        return jsonResponse({ error: "Enter a valid team member name." }, 400, origin);
      }

      if (
        !email ||
        email.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      ) {
        return jsonResponse({ error: "Enter a valid email address." }, 400, origin);
      }

      if (!origin || !allowedOrigins.has(origin)) {
        return jsonResponse({ error: "Invalid application origin." }, 403, origin);
      }

      const { data: invitation, error: inviteError } =
        await supabase.auth.admin.inviteUserByEmail(email, {
          data: { full_name: fullName, role: accountRole },
          redirectTo: `${origin}/login`,
        });

      if (inviteError || !invitation.user) {
        console.error("Employee invitation failed:", inviteError?.message);
        return jsonResponse({
          error: "Invitation failed. Check whether this email already has an account.",
        }, 409, origin);
      }

      const employeeId = invitation.user.id;

      const { error: profileError } = await supabase
        .from("profiles")
        .update({
          full_name: fullName,
          email,
          role: accountRole,
          is_active: true,
        })
        .eq("id", employeeId);

      if (profileError) {
        console.error("Employee profile setup failed:", profileError.message);
        await supabase.auth.admin.deleteUser(employeeId);

        return jsonResponse({
          error: "Employee profile setup failed. Invitation was rolled back.",
        }, 500, origin);
      }

      await supabase.from("activity_logs").insert({
        user_id: user.id,
        record_type: "employee",
        record_id: employeeId,
        action: "employee_invited",
        new_values: { email, full_name: fullName },
      });

      return jsonResponse({
        success: true,
        message: `${accountRole === "sales" ? "Sales" : "Marketing"} invitation sent successfully.`,
      }, 200, origin);
    }

    // DEACTIVATE OR REACTIVATE EMPLOYEE
    if (action === "deactivate" || action === "reactivate") {
      const employeeId =
        typeof body.employee_id === "string" ? body.employee_id : "";

      if (!employeeId) {
        return jsonResponse({ error: "Team account ID is required." }, 400, origin);
      }

      const { data: employee, error: employeeError } = await supabase
        .from("profiles")
        .select("id, email, role, is_active")
        .eq("id", employeeId)
        .single();

      if (
        employeeError ||
        !employee ||
        !["employee", "sales"].includes(employee?.role || "")
      ) {
        return jsonResponse({ error: "Team account not found." }, 404, origin);
      }

      if (action === "deactivate" && employee.is_active === false) {
        return jsonResponse({ error: "Team account is already inactive." }, 409, origin);
      }

      if (action === "reactivate" && employee.is_active === true) {
        return jsonResponse({ error: "Team account is already active." }, 409, origin);
      }

      if (action === "deactivate") {
        const { error: banError } = await supabase.auth.admin
          .updateUserById(employeeId, { ban_duration: "876000h" });

        if (banError) {
          console.error("Employee access block failed:", banError.message);
          return jsonResponse({ error: "Could not deactivate login access." }, 500, origin);
        }

        const { error: profileError } = await supabase
          .from("profiles")
          .update({ is_active: false })
          .eq("id", employeeId);

        if (profileError) {
          await supabase.auth.admin.updateUserById(employeeId, {
            ban_duration: "none",
          });

          return jsonResponse({ error: "Could not deactivate team account." }, 500, origin);
        }
      } else {
        const { error: profileError } = await supabase
          .from("profiles")
          .update({ is_active: true })
          .eq("id", employeeId);

        if (profileError) {
          return jsonResponse({ error: "Could not reactivate team account." }, 500, origin);
        }

        const { error: unbanError } = await supabase.auth.admin
          .updateUserById(employeeId, { ban_duration: "none" });

        if (unbanError) {
          await supabase
            .from("profiles")
            .update({ is_active: false })
            .eq("id", employeeId);

          return jsonResponse({ error: "Could not restore team account login access." }, 500, origin);
        }
      }

      await supabase.from("activity_logs").insert({
        user_id: user.id,
        record_type: "employee",
        record_id: employeeId,
        action: action === "deactivate"
          ? "employee_deactivated"
          : "employee_reactivated",
        old_values: { is_active: employee.is_active },
        new_values: { is_active: action === "reactivate" },
      });

      return jsonResponse({
        success: true,
        message: action === "deactivate"
          ? "Team account deactivated successfully."
          : "Team account reactivated successfully.",
      }, 200, origin);
    }

    return jsonResponse({ error: "Unsupported action." }, 400, origin);
  } catch (error) {
    console.error("Employee management error:", error);
    return jsonResponse({ error: "Unexpected server error." }, 500, req.headers.get("Origin"));
  }
});
