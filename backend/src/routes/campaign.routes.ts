import { Router } from 'express';
import { endpoints } from '../contracts';
import { validateRequest } from '../middleware/validation.middleware';
import {
  getCampaignInsightsController,
  listCampaignsController,
  syncCampaignsController,
} from '../controllers/campaign.controller';
import { authenticate } from '../middleware/auth.middleware';
import { requireWorkspace } from '../middleware/workspace.middleware';

const campaignRouter = Router();

campaignRouter.post(
  '/sync',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.syncCampaigns),
  syncCampaignsController
);
campaignRouter.get(
  '/',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.listCampaigns),
  listCampaignsController
);
campaignRouter.get(
  '/:id/insights',
  authenticate,
  requireWorkspace,
  validateRequest(endpoints.getCampaignInsights),
  getCampaignInsightsController
);

export default campaignRouter;
