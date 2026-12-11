import express from "express";
import crypto from "crypto";
import { adminAuth } from "../middleware/auth.middleware.js";
import twoFactorService from "../services/twoFactor.service.js";

const router = express.Router();

const ok = (res, data, message = "Success", status = 200) =>
  res.status(status).json({ success: true, message, data });

const fail = (res, message = "Server error", status = 500) =>
  res.status(status).json({ success: false, message });

/**
 * GET /api/admin/test-otp/config & /api/test-otp/config
 * Retrieves 2Factor configuration status (NEVER returns plaintext or encrypted API key)
 */
router.get(["/admin/test-otp/config", "/test-otp/config"], adminAuth, async (_req, res) => {
  try {
    const config = await twoFactorService.getConfig();
    return ok(res, config);
  } catch (error) {
    return fail(res, error.message || "Failed to load 2Factor configuration.", 500);
  }
});

/**
 * POST /api/admin/test-otp/config & /api/test-otp/config
 * Encrypts and saves 2Factor API Key into PostgreSQL
 */
router.post(["/admin/test-otp/config", "/test-otp/config"], adminAuth, async (req, res) => {
  try {
    const { api_key, template_identifiers } = req.body || {};
    const adminId = req.admin?.admin_id || req.admin?.id || req.admin?.email || "Admin";
    const result = await twoFactorService.saveConfig({
      apiKey: api_key,
      templateIdentifiers: template_identifiers,
      adminIdentifier: adminId,
    });
    return ok(res, result, "2Factor SMS configuration saved and encrypted successfully.");
  } catch (error) {
    return fail(res, error.message || "Failed to save 2Factor configuration.", 400);
  }
});

/**
 * POST /api/admin/test-otp/send & /api/test-otp/send
 * Sends a real test OTP to a mobile number using 2Factor AUTOGEN API
 */
router.post(["/admin/test-otp/send", "/test-otp/send"], adminAuth, async (req, res) => {
  try {
    const { mobile, template } = req.body || {};
    const adminId = req.admin?.admin_id || req.admin?.id || req.admin?.email || "Admin";
    const result = await twoFactorService.sendTestOtp({ mobile, template, adminId });
    return ok(res, result, "Test OTP sent successfully.");
  } catch (error) {
    return fail(res, error.message || "Failed to send test OTP.", 400);
  }
});

/**
 * POST /api/admin/test-otp/verify & /api/test-otp/verify
 * Verifies a received OTP against the 2Factor Session ID
 */
router.post(["/admin/test-otp/verify", "/test-otp/verify"], adminAuth, async (req, res) => {
  try {
    const { session_id, otp } = req.body || {};
    const adminId = req.admin?.admin_id || req.admin?.id || req.admin?.email || "Admin";
    const result = await twoFactorService.verifyTestOtp({ sessionId: session_id, otp, adminId });
    return ok(res, result, result.message || "OTP verification successful.");
  } catch (error) {
    return fail(res, error.message || "OTP verification failed.", 400);
  }
});

/**
 * POST /api/auth/send-custom-otp
 * Public (or x-relay-secret protected if SMS_RELAY_SECRET is set) SMS OTP relay.
 * Sends the caller's pre-generated 6-digit OTP via 2Factor without storing or generating an OTP.
 */
router.post("/auth/send-custom-otp", async (req, res) => {
  try {
    const relaySecret = String(process.env.SMS_RELAY_SECRET || "").trim();
    if (relaySecret) {
      const providedSecret = String(req.headers["x-relay-secret"] || "");
      const expectedBuf = Buffer.from(relaySecret, "utf8");
      const providedBuf = Buffer.from(providedSecret, "utf8");
      if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
        return fail(res, "Unauthorized relay request.", 401);
      }
    }

    const { mobile_no, otp } = req.body || {};
    const data = await twoFactorService.dispatchCustomOtpRelay({
      mobile: mobile_no,
      otp,
    });
    return ok(res, data, "OTP sent successfully via SMS.");
  } catch (error) {
    if (error.statusCode === 400) {
      return fail(res, error.message, 400);
    }
    console.warn("[TwoFactor Relay Error]:", error.message);
    return fail(res, "Failed to send SMS OTP.", 502);
  }
});

/**
 * GET /api/admin/test-otp/logs & /api/test-otp/logs
 * Retrieves masked audit history of test OTP attempts
 */
router.get(["/admin/test-otp/logs", "/test-otp/logs"], adminAuth, async (req, res) => {
  try {
    const limit = Number(req.query.limit) || 20;
    const logs = await twoFactorService.getLogs(limit);
    return ok(res, logs);
  } catch (error) {
    return fail(res, error.message || "Failed to load audit logs.", 500);
  }
});

export default router;
