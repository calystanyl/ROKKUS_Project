const express = require('express');
const router = express.Router();
const {
  getAllStocks,
  getStockById,
  createStock,
  updateStock,
  deleteStock,
  notifyTelegramStockSummary,
} = require('../controllers/stockController');
const { authenticateToken, authorizeRoles } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validateMiddleware');
const { createStockSchema, updateStockSchema } = require('../validations/schemas');

router.get('/', authenticateToken, authorizeRoles('pemilik', 'manajer'), getAllStocks);
router.post(
  '/notify-telegram',
  authenticateToken,
  authorizeRoles('pemilik', 'manajer'),
  notifyTelegramStockSummary
);
router.get('/:id', authenticateToken, authorizeRoles('pemilik', 'manajer'), getStockById);

router.post(
  '/',
  authenticateToken,
  authorizeRoles('pemilik'),
  validate(createStockSchema),
  createStock
);

router.put(
  '/:id',
  authenticateToken,
  authorizeRoles('pemilik'),
  validate(updateStockSchema),
  updateStock
);

router.delete('/:id', authenticateToken, authorizeRoles('pemilik'), deleteStock);

module.exports = router;