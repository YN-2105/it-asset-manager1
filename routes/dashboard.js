const router = require('express').Router();
const dashboard = require('../controllers/dashboardController');

router.get('/', dashboard.index);

module.exports = router;