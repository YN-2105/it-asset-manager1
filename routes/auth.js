const router = require('express').Router();
const auth = require('../controllers/authController');
const { registerRules } = require('../middleware/authValidator');

router.get('/login', auth.showLogin);
router.post('/login', auth.login);
router.get('/register', auth.showRegister);
router.post('/register', registerRules, auth.register);
router.get('/logout', auth.logout);

module.exports = router;
