const express = require('express');
const router = express.Router();
const syncController = require('../controllers/syncController');
const authMiddleware = require('../middleware/auth');

router.get('/', authMiddleware, syncController.pull);
router.post('/', authMiddleware, syncController.sync);

module.exports = router;
