const express = require('express');
const router = express.Router();
const { getMaterialReferences } = require('../controllers/materialReferenceController');
const { authenticateToken, authorizeRoles } = require('../middlewares/authMiddleware');

router.get('/', authenticateToken, authorizeRoles('pemilik', 'manajer'), getMaterialReferences);

module.exports = router;
