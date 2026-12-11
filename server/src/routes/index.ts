import { Router } from 'express';
import auth from './auth';
import employees from './employees';
import teams from './teams';
import devices from './devices';
import activity from './activity';
import screenshots from './screenshots';
import analytics from './analytics';
import reports from './reports';
import company from './company';
import products from './products';
import settings from './settings';

const router = Router();

router.use('/auth', auth);
router.use('/employees', employees);
router.use('/teams', teams);
router.use('/devices', devices);
router.use('/activity', activity);
router.use('/screenshots', screenshots);
router.use('/analytics', analytics);
router.use('/reports', reports);
router.use('/company', company);
router.use('/products', products);
router.use('/settings', settings);

export default router;
