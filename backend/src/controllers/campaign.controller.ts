import { NextFunction, Request, Response } from 'express';
import { endpoints } from '../contracts';
import { queryOf } from '../middleware/validation.middleware';
import { getCampaignInsights, listCampaigns, syncCampaigns } from '../services/campaign.service';
import { respond } from '../utils/respond';
import { toCampaign, toCampaignInsights } from '../utils/serializers';

export async function syncCampaignsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { adAccountId } = req.body as { adAccountId: string };
    const syncedCount = await syncCampaigns(adAccountId, req.workspaceId!);
    respond(res, endpoints.syncCampaigns, {
      data: { message: `Successfully synced ${syncedCount} campaign(s).`, syncedCount },
    });
  } catch (error) {
    next(error);
  }
}

export async function listCampaignsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { adAccountId, ...page } = queryOf(req, endpoints.listCampaigns);
    const { items, pagination } = await listCampaigns(req.workspaceId!, page, adAccountId);
    respond(res, endpoints.listCampaigns, { data: items.map(toCampaign), pagination });
  } catch (error) {
    next(error);
  }
}

export async function getCampaignInsightsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { dateStart, dateStop } = queryOf(req, endpoints.getCampaignInsights);
    const insights = await getCampaignInsights(
      req.params.id as string,
      req.workspaceId!,
      new Date(dateStart),
      new Date(dateStop)
    );
    respond(res, endpoints.getCampaignInsights, { data: toCampaignInsights(insights) });
  } catch (error) {
    next(error);
  }
}
