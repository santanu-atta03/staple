/**
 * Admin RBAC middleware.
 * Usage: createAdminAuth(['SuperAdmin', 'Admin']) returns an Express middleware
 * that ensures req.user has at least one of the required admin roles.
 */

const createAdminAuth = (allowedRoles = []) => {
  return async (req, res, next) => {
    try {
      // Ensure user is authenticated
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'Unauthorized: no user' });
      }

      // Reject suspended accounts
      if (req.user.isSuspended === true) {
        return res.status(403).json({ success: false, message: 'Forbidden: account is suspended' });
      }

      // adminRoles is an array of strings (may be empty)
      const userRoles = req.user.adminRoles || [];
      const hasRole = allowedRoles.length === 0 || allowedRoles.some(r => userRoles.includes(r));
      if (!hasRole) {
        return res.status(403).json({ success: false, message: 'Forbidden: insufficient admin privileges' });
      }

      // Attach allowedRoles to request for downstream logging if needed
      req.adminAllowedRoles = allowedRoles;
      next();
    } catch (err) {
      console.error('Admin auth middleware error', err);
      res.status(500).json({ success: false, message: 'Internal server error' });
    }
  };
};

module.exports = { createAdminAuth };
