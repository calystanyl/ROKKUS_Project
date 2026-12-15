const express = require('express');
const router = express.Router();
const {
  getMonthlyReport,
  getDailyFinancialSummaries,
  getMonthlyStockRecaps,
} = require('../controllers/financeController');
const { authenticateToken, authorizeRoles } = require('../middlewares/authMiddleware');

const allowedRoles = authorizeRoles('pemilik', 'manajer');

router.get('/monthly-report', authenticateToken, allowedRoles, getMonthlyReport);
router.get('/daily-summaries', authenticateToken, allowedRoles, getDailyFinancialSummaries);
router.get('/stock-recaps', authenticateToken, allowedRoles, getMonthlyStockRecaps);

module.exports = router;
