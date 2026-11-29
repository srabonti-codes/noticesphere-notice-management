import express from 'express';
import { updateProfile, changePassword } from '../Controllers/userControllers.js';
import { verifyTokenMiddleware } from '../Middlewares/authMiddleware.js';
import multer from 'multer';

const router = express.Router();
const upload = multer({
    dest: 'uploads/',
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        if (!file.mimetype?.startsWith('image/')) {
            return cb(new multer.MulterError('LIMIT_UNEXPECTED_FILE', file.fieldname));
        }
        cb(null, true);
    },
});

router.put('/update-profile', verifyTokenMiddleware, upload.single('avatar'), updateProfile);
router.put('/change-password', verifyTokenMiddleware, changePassword);

export default router;
