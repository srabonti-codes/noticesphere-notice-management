import "dotenv/config";
import { fileURLToPath } from "url";
import { createServer } from "http";

import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import authRoutes from './Routes/authRoutes.js';
import userRoutes from './Routes/userRoutes.js';
import adminRoutes from "./Routes/adminRoutes.js";
import studentRoutes from "./Routes/studentRoutes.js";
import teacherRoutes from "./Routes/teacherRoutes.js";
import noticeRoutes from "./Routes/noticeRoutes.js";
import likeRoutes from "./Routes/likeRoutes.js";
import commentRoutes from "./Routes/commentRoutes.js";
import notificationRoutes from "./Routes/notificationRoutes.js";
import shareRoutes from "./Routes/shareRoutes.js";
import emailRoutes from "./Routes/emailRoutes.js";
import { initializeRealtime } from "./utils/realtime.js";

const app = express();

const allowedOrigins = (process.env.FRONTEND_URL || "http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

app.disable("x-powered-by");
app.use(cors({
    origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
        return callback(new Error("Origin is not allowed by CORS"));
    },
    credentials: true
}));

app.use(cookieParser());
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

app.use('/api/auth', authRoutes);
app.use('/api/user', userRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/student', studentRoutes);
app.use('/api/teacher', teacherRoutes);
app.use('/api/notice', noticeRoutes);
app.use('/api/like', likeRoutes);
app.use('/api/comment', commentRoutes);
app.use('/api/notification', notificationRoutes);
app.use('/api/share', shareRoutes);
app.use('/api/email', emailRoutes);

app.use((req, res) => {
    res.status(404).json({ message: "Route not found" });
});

app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error?.code?.startsWith("LIMIT_")) {
        return res.status(400).json({ message: "Invalid or oversized upload" });
    }
    if (error.message === "Origin is not allowed by CORS") {
        return res.status(403).json({ message: "Origin is not allowed" });
    }
    console.error("Unhandled application error:", error);
    return res.status(error.status || 500).json({
        message: error.status ? error.message : "Internal server error",
    });
});

export default app;

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1].replaceAll("/", "\\")) {
    const port = Number(process.env.PORT) || 5000;
    const server = createServer(app);
    initializeRealtime(server, allowedOrigins);
    server.listen(port, () => {
        console.log(`Server running on port ${port}`);
    });
}
