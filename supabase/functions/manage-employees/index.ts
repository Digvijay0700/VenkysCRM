
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "http://localhost:5173",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const jsonResponse = (
  body: Record<string, unknown>,
  status = 200,
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");

    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
      console.error("Required server configuration is missing.");
      return jsonResponse({ error: "Server configuration error." }, 500);
    }

    const authorization = req.headers.get("Authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return jsonResponse({ error: "Authentication required." }, 401);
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
      return jsonResponse({ error: "Invalid login session." }, 401);
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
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
      return jsonResponse({ error: "Active Admin access required." }, 403);
    }

    const body = await req.json();

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return jsonResponse({ error: "Invalid request body." }, 400);
    }

    const { action } = body;

    // INVITE EMPLOYEE
    if (action === "invite") {
      const fullName =
        typeof body.full_name === "string" ? body.full_name.trim() : "";
      const email =
        typeof body.email === "string"
          ? body.email.trim().toLowerCase()
          : "";

      if (!fullName || fullName.length > 100) {
        return jsonResponse({ error: "Enter a valid employee name." }, 400);
      }

      if (
        !email ||
        email.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      ) {
        return jsonResponse({ error: "Enter a valid email address." }, 400);
      }

      const origin = req.headers.get("Origin");

      if (origin !== "http://localhost:5173") {
        return jsonResponse({ error: "Invalid application origin." }, 403);
      }

      const { data: invitation, error: inviteError } =
        await supabase.auth.admin.inviteUserByEmail(email, {
          data: { full_name: fullName },
          redirectTo: `${origin}/login`,
        });

      if (inviteError || !invitation.user) {
        console.error("Employee invitation failed:", inviteError?.message);
        return jsonResponse({
          error: "Invitation failed. Check whether this email already has an account.",
        }, 409);
      }

      const employeeId = invitation.user.id;

      const { error: profileError } = await supabase
        .from("profiles")
        .update({
          full_name: fullName,
          email,
          role: "employee",
          is_active: true,
        })
        .eq("id", employeeId);

      if (profileError) {
        console.error("Employee profile setup failed:", profileError.message);
        await supabase.auth.admin.deleteUser(employeeId);

        return jsonResponse({
          error: "Employee profile setup failed. Invitation was rolled back.",
        }, 500);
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
        message: "Employee invitation sent successfully.",
      });
    }

    // DEACTIVATE OR REACTIVATE EMPLOYEE
    if (action === "deactivate" || action === "reactivate") {
      const employeeId =
        typeof body.employee_id === "string" ? body.employee_id : "";

      if (!employeeId) {
        return jsonResponse({ error: "Employee ID is required." }, 400);
      }

      const { data: employee, error: employeeError } = await supabase
        .from("profiles")
        .select("id, email, role, is_active")
        .eq("id", employeeId)
        .single();

      if (
        employeeError ||
        !employee ||
        employee.role !== "employee"
      ) {
        return jsonResponse({ error: "Employee account not found." }, 404);
      }

      if (action === "deactivate" && employee.is_active === false) {
        return jsonResponse({ error: "Employee is already inactive." }, 409);
      }

      if (action === "reactivate" && employee.is_active === true) {
        return jsonResponse({ error: "Employee is already active." }, 409);
      }

      if (action === "deactivate") {
        const { error: banError } = await supabase.auth.admin
          .updateUserById(employeeId, { ban_duration: "876000h" });

        if (banError) {
          console.error("Employee access block failed:", banError.message);
          return jsonResponse({ error: "Could not deactivate login access." }, 500);
        }

        const { error: profileError } = await supabase
          .from("profiles")
          .update({ is_active: false })
          .eq("id", employeeId);

        if (profileError) {
          await supabase.auth.admin.updateUserById(employeeId, {
            ban_duration: "none",
          });

          return jsonResponse({ error: "Could not deactivate employee." }, 500);
        }
      } else {
        const { error: profileError } = await supabase
          .from("profiles")
          .update({ is_active: true })
          .eq("id", employeeId);

        if (profileError) {
          return jsonResponse({ error: "Could not reactivate employee." }, 500);
        }

        const { error: unbanError } = await supabase.auth.admin
          .updateUserById(employeeId, { ban_duration: "none" });

        if (unbanError) {
          await supabase
            .from("profiles")
            .update({ is_active: false })
            .eq("id", employeeId);

          return jsonResponse({ error: "Could not restore employee login access." }, 500);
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
          ? "Employee deactivated successfully."
          : "Employee reactivated successfully.",
      });
    }

    return jsonResponse({ error: "Unsupported action." }, 400);
  } catch (error) {
    console.error("Employee management error:", error);
    return jsonResponse({ error: "Unexpected server error." }, 500);
  }
});
