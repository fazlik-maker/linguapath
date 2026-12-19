
require("dotenv").config();

const express = require("express");
const path = require("path");
const pool = require("./db");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: "100kb" }));

const session = require("express-session");
const PgSession = require("connect-pg-simple")(session);

if (!process.env.SESSION_SECRET) {
    throw new Error("SESSION_SECRET is missing in .env");
}

app.use(session({
    store: new PgSession({
        pool: pool,
        tableName: "user_sessions",
        createTableIfMissing: true
    }),

    name: "linguapath.sid",
    secret: process.env.SESSION_SECRET,

    resave: false,
    saveUninitialized: false,

    cookie: {
        httpOnly: true,
        secure: false,
        sameSite: "lax",
        maxAge: 7 * 24 * 60 * 60 * 1000
    }
}));

const authRoutes = require("./routes/auth");
app.use("/api/auth", authRoutes);

const attemptRoutes = require("./routes/attempts");
app.use("/api/attempts", attemptRoutes);
const analyticsRoutes = require("./routes/analytics");
app.use("/api/analytics", analyticsRoutes);
const adminRoutes = require("./routes/admin");
app.use("/api/admin", adminRoutes);
const cmsRoutes = require("./routes/cms");
app.use("/api/cms", cmsRoutes);
const mockTestRoutes = require("./routes/mock-tests");

app.use("/api/mock-tests", mockTestRoutes);
const examSessionRoutes = require("./routes/exam-sessions");

app.use("/api/exam-sessions", examSessionRoutes);
app.use(express.static(
    path.join(__dirname, "public")
));

app.get("/api/health", async (req, res) => {
    try {
        await pool.query("SELECT 1");

        res.json({
            status: "online",
            database: "connected"
        });

    } catch (error) {
        res.status(503).json({
            status: "error",
            database: "disconnected"
        });
    }
});

async function startServer() {
    try {
        await pool.query("SELECT 1");

        console.log("PostgreSQL connected successfully!");

        app.listen(PORT, "127.0.0.1", () => {
            console.log(
                `LinguaPath: http://localhost:${PORT}`
            );
        });

    } catch (error) {
        console.error("Database error:", error.message);
        process.exit(1);
    }
}

startServer();
