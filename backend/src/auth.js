const jwt = require("jsonwebtoken");
const { pool } = require("./db");

const secret = process.env.JWT_SECRET;
if (!secret?.trim()) throw new Error("Set JWT_SECRET before starting the backend");

function signToken(user) {
  const { id, username, email, role } = user;
  return jwt.sign({ id, username, email, role }, secret, {
    algorithm: "HS256",
    expiresIn: "1h",
  });
}

async function requireAuthenticatedUser(req, res, next) {
  const match = /^Bearer (\S+)$/i.exec(req.get("authorization") || "");
  let identity;
  try {
    identity = jwt.verify(match?.[1], secret, { algorithms: ["HS256"] });
  } catch {
    return res.status(401).json({ success: false, message: "Authentication required" });
  }

  const result = await pool.query(
    "SELECT id, role FROM users WHERE id = $1 AND is_active IS TRUE",
    [identity.id]
  );
  if (!result.rowCount) {
    return res.status(401).json({ success: false, message: "Account unavailable" });
  }
  req.user = result.rows[0];
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (roles.includes(req.user.role)) return next();
    return res.status(403).json({ success: false, message: "Insufficient permissions" });
  };
}

module.exports = { signToken, requireAuthenticatedUser, requireRole };
