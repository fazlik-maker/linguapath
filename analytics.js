
const express = require("express");
const rateLimit = require("express-rate-limit");
const pool = require("../db");

const router = express.Router();

const analyticsLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    message: {
        success: false,
        message: "Too many events."
    }
});

const allowedEvents = [
    "page_view",
    "test_started",
    "test_completed",
    "registration_clicked",
    "lesson_started",
    "lesson_completed"
];

const allowedPages = [
    "/",
    "/index.html",
    "/welcome.html",
    "/test-entry.html",
    "/mock-test.html",
    "/results.html",
    "/analysis.html",
    "/courses.html",
    "/lesson.html",
    "/register.html",
    "/login.html",
    "/dashboard.html"
];

router.post("/event", analyticsLimiter, async (req, res) => {
    try {
        if (!req.is("application/json")) {
            return res.status(415).json({
                success: false
            });
        }

        const {
            visitorId,
            eventType,
            page,
            referrer
        } = req.body || {};

        if (
            typeof visitorId !== "string" ||
            !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(visitorId) ||
            !allowedEvents.includes(eventType) ||
            !allowedPages.includes(page)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid analytics event."
            });
        }

        const userAgent = req.headers["user-agent"] || "";

        let deviceType = "desktop";

        if (/iPad|Tablet/i.test(userAgent)) {
            deviceType = "tablet";
        } else if (/Mobile|Android|iPhone/i.test(userAgent)) {
            deviceType = "mobile";
        }

        let referrerHost = null;

        if (typeof referrer === "string" && referrer) {
            try {
                const url = new URL(referrer);

                if (["http:", "https:"].includes(url.protocol)) {
                    referrerHost = url.hostname.slice(0, 255);
                }
            } catch {
                referrerHost = null;
            }
        }

        await pool.query(
            `INSERT INTO analytics_events
                (
                    visitor_id,
                    user_id,
                    event_type,
                    page,
                    referrer,
                    device_type
                )
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [
                visitorId,
                req.session?.userId || null,
                eventType,
                page,
                referrerHost,
                deviceType
            ]
        );

        res.status(201).json({
            success: true
        });

    } catch (error) {
        console.error("Analytics error:", error.message);

        res.status(500).json({
            success: false
        });
    }
});

module.exports = router;
