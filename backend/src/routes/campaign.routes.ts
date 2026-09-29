import { Router } from 'express';
import {
  getCampaignInsightsController,
  listCampaignsController,
  syncCampaignsController,
} from '../controllers/campaign.controller';
import { authenticate } from '../middleware/auth.middleware';
import { requireWorkspace } from '../middleware/workspace.middleware';

const campaignRouter = Router();

campaignRouter.post('/sync', authenticate, requireWorkspace, syncCampaignsController);
campaignRouter.get('/', authenticate, requireWorkspace, listCampaignsController);
campaignRouter.get('/:id/insights', authenticate, requireWorkspace, getCampaignInsightsController);

export default campaignRouter;
