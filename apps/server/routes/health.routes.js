import express from "express";
import mongoose from "mongoose";

const router = express.Router();

router.get("/health", (req, res) => {
  res.status(200).json({ status: "ok", uptime: Math.round(process.uptime()) });
});

router.get("/ready", (req, res) => {
  const dbUp = mongoose.connection.readyState === 1;
  res.status(dbUp ? 200 : 503).json({
    status: dbUp ? "ready" : "not_ready",
    db: dbUp ? "connected" : "disconnected",
  });
});

export default router;