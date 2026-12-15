const express = require('express');
const router = express.Router();
const {
  getDailyNotes,
  getDailyNoteByDate,
  createDailyNote,
  updateDailyNote,
  getDailyNoteStatus,
  getDailyNoteSuggestions,
} = require('../controllers/dailyNoteController');
const { authenticateToken, authorizeRoles } = require('../middlewares/authMiddleware');
const validate = require('../middlewares/validateMiddleware');
const { dailyNoteSchema } = require('../validations/schemas');

const viewRoles = authorizeRoles('pemilik', 'manajer');
const editRoles = authorizeRoles('pemilik');

router.get('/status', authenticateToken, viewRoles, getDailyNoteStatus);
router.get('/suggestions', authenticateToken, viewRoles, getDailyNoteSuggestions);
router.get('/', authenticateToken, viewRoles, getDailyNotes);
router.get('/:date', authenticateToken, viewRoles, getDailyNoteByDate);
router.post('/', authenticateToken, editRoles, validate(dailyNoteSchema), createDailyNote);
router.put('/:date', authenticateToken, editRoles, validate(dailyNoteSchema), updateDailyNote);

module.exports = router;
