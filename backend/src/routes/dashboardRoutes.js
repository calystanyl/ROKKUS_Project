const express = require('express');
const router = express.Router();
const {
  getDashboardData,
  getActualStockAnalysis,
} = require('../controllers/dashboardController');
const { authenticateToken, authorizeRoles } = require('../middlewares/authMiddleware');

const allowedRoles = authorizeRoles('pemilik', 'manajer');

router.get('/', authenticateToken, allowedRoles, getDashboardData);
router.get('/summary', authenticateToken, allowedRoles, getDashboardData);
router.get('/ai-summary', authenticateToken, allowedRoles, getDashboardData);
router.get('/actual-analysis', authenticateToken, allowedRoles, getActualStockAnalysis);

module.exports = router;
