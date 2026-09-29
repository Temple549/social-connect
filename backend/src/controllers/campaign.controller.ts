import { NextFunction, Request, Response } from 'express';
import {
  getCampaignInsights,
  listCampaigns,
  syncCampaigns,
} from '../services/campaign.service';

/**
 * POST /api/v1/campaigns/sync
 * 
 * Sync campaigns from Meta for a specific ad account.
 */
export async function syncCampaignsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.workspaceId) {
      res.status(401).json({ message: 'Workspace context required.' });
      return;
    }

    const { adAccountId } = req.body;

    if (!adAccountId || typeof adAccountId !== 'string') {
      res.status(400).json({ message: 'Ad account ID is required.' });
      return;
    }

    const syncedCount = await syncCampaigns(adAccountId, req.workspaceId);

    res.status(200).json({
      message: `Successfully synced ${syncedCount} campaign(s).`,
      syncedCount,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/campaigns
 * 
 * List campaigns for the workspace.
 * Optional query param: adAccountId
 */
export async function listCampaignsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.workspaceId) {
      res.status(401).json({ message: 'Workspace context required.' });
      return;
    }

    const adAccountId =
      typeof req.query.adAccountId === 'string' && req.query.adAccountId
        ? req.query.adAccountId
        : undefined;

    const campaigns = await listCampaigns(req.workspaceId, adAccountId);

    res.status(200).json({ campaigns });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/campaigns/:id/insights
 * 
 * Get insights for a specific campaign.
 * Query params: dateStart, dateStop (ISO date strings)
 */
export async function getCampaignInsightsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.workspaceId) {
      res.status(401).json({ message: 'Workspace context required.' });
      return;
    }

    const rawCampaignId = req.params.id;
    const campaignId = Array.isArray(rawCampaignId) ? rawCampaignId[0] : rawCampaignId;

    if (!campaignId) {
      res.status(400).json({ message: 'Campaign ID is required.' });
      return;
    }

    const dateStartStr =
      typeof req.query.dateStart === 'string' ? req.query.dateStart : undefined;
    const dateStopStr =
      typeof req.query.dateStop === 'string' ? req.query.dateStop : undefined;

    if (!dateStartStr || !dateStopStr) {
      res.status(400).json({ message: 'dateStart and dateStop query params are required.' });
      return;
    }

    const dateStart = new Date(dateStartStr);
    const dateStop = new Date(dateStopStr);

    if (isNaN(dateStart.getTime()) || isNaN(dateStop.getTime())) {
      res.status(400).json({ message: 'Invalid date format.' });
      return;
    }

    // Bound the date range to 90 days
    const maxRangeMs = 90 * 24 * 60 * 60 * 1000;
    if (dateStop.getTime() - dateStart.getTime() > maxRangeMs) {
      res.status(400).json({ message: 'Date range cannot exceed 90 days.' });
      return;
    }

    const insights = await getCampaignInsights(campaignId, req.workspaceId, dateStart, dateStop);

    res.status(200).json({ insights });
  } catch (error) {
    next(error);
  }
}
