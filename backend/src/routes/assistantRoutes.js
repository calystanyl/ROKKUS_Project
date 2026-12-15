const express = require('express');
const router = express.Router();
const { chatWithInventoryAssistant } = require('../controllers/assistantController');
const { authenticateToken, authorizeRoles } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validateMiddleware');
const { chatAssistantSchema } = require('../validations/schemas');

router.post(
  '/chat',
  authenticateToken,
  authorizeRoles('pemilik', 'manajer'),
  validate(chatAssistantSchema),
  chatWithInventoryAssistant
);

module.exports = router;
