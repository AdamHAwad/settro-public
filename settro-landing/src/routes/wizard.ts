import express, { Request, Response } from 'express';
import { WizardService } from '../services/wizard';
import { logger } from '../lib/logger';
import type {
  ApiResponse,
  URLParseResponse,
  AIExtractionResponse,
  CorrectionResponse,
  SaveClientConfigResponse,
  LoadClientConfigResponse,
} from '../types';

const router = express.Router();
const wizardService = new WizardService();

/**
 * POST /api/wizard/parse-url
 *
 * Parse a URL and extract its content as markdown
 *
 * Request body:
 * {
 *   url: string
 * }
 */
router.post('/parse-url', async (req: Request, res: Response<ApiResponse<URLParseResponse>>) => {
  try {
    const { url } = req.body;

    if (!url || typeof url !== 'string') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'URL is required and must be a string',
        },
      });
    }

    logger.info({ url }, 'Parsing URL for wizard');

    const result = await wizardService.parseURL(url);

    if (!result.success) {
      return res.status(400).json({
        success: false,
        data: result,
        error: {
          code: 'PARSE_FAILED',
          message: result.error || 'Failed to parse URL',
        },
      });
    }

    return res.json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    logger.error({ error, url: req.body.url }, 'Failed to parse URL');
    return res.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error while parsing URL',
      },
    });
  }
});

/**
 * POST /api/wizard/extract
 *
 * Extract offering data from page content using AI
 *
 * Request body:
 * {
 *   url: string,
 *   content: string,
 *   offering_type: string
 * }
 */
router.post('/extract', async (req: Request, res: Response<ApiResponse<AIExtractionResponse>>) => {
  try {
    const { url, content, offering_type } = req.body;

    if (!url || typeof url !== 'string') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'URL is required',
        },
      });
    }

    if (!content || typeof content !== 'string') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'Content is required',
        },
      });
    }

    if (!offering_type || typeof offering_type !== 'string') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'Offering type is required',
        },
      });
    }

    logger.info({ url, offeringType: offering_type, contentLength: content.length }, 'Extracting offering data with AI');

    const result = await wizardService.extractOfferingData(url, content, offering_type);

    if (!result.success) {
      return res.status(500).json({
        success: false,
        data: result,
        error: {
          code: 'EXTRACTION_FAILED',
          message: result.error || 'Failed to extract offering data',
        },
      });
    }

    return res.json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    logger.error({ error, url: req.body.url }, 'Failed to extract offering data');
    return res.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error during AI extraction',
      },
    });
  }
});

/**
 * POST /api/wizard/correct
 *
 * Process user correction and update extracted data
 *
 * Request body:
 * {
 *   current_data: ExtractedOfferingData,
 *   user_correction: string
 * }
 */
router.post('/correct', async (req: Request, res: Response<ApiResponse<CorrectionResponse>>) => {
  try {
    const { current_data, user_correction } = req.body;

    if (!current_data || typeof current_data !== 'object') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'Current data is required',
        },
      });
    }

    if (!user_correction || typeof user_correction !== 'string') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'User correction is required',
        },
      });
    }

    logger.info({ userCorrection: user_correction.substring(0, 100) }, 'Processing user correction');

    const result = await wizardService.handleCorrection(current_data, user_correction);

    if (!result.success) {
      return res.status(500).json({
        success: false,
        data: result,
        error: {
          code: 'CORRECTION_FAILED',
          message: result.error || 'Failed to process correction',
        },
      });
    }

    return res.json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    logger.error({ error }, 'Failed to process correction');
    return res.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error while processing correction',
      },
    });
  }
});

/**
 * POST /api/wizard/save
 *
 * Save client configuration to database
 *
 * Request body:
 * {
 *   user_id: string,
 *   offering_type: string,
 *   extracted_data: ExtractedOfferingData,
 *   source_url: string
 * }
 */
router.post('/save', async (req: Request, res: Response<ApiResponse<SaveClientConfigResponse>>) => {
  try {
    const { user_id, offering_type, extracted_data, source_url } = req.body;

    if (!user_id || typeof user_id !== 'string') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'User ID is required',
        },
      });
    }

    if (!offering_type || typeof offering_type !== 'string') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'Offering type is required',
        },
      });
    }

    if (!extracted_data || typeof extracted_data !== 'object') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'Extracted data is required',
        },
      });
    }

    if (!source_url || typeof source_url !== 'string') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'Source URL is required',
        },
      });
    }

    logger.info({ userId: user_id, offeringType: offering_type }, 'Saving client configuration');

    const result = await wizardService.saveClientConfig(user_id, offering_type, extracted_data, source_url);

    if (!result.success) {
      return res.status(500).json({
        success: false,
        data: result,
        error: {
          code: 'SAVE_FAILED',
          message: result.error || 'Failed to save configuration',
        },
      });
    }

    return res.json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    logger.error({ error, userId: req.body.user_id }, 'Failed to save client configuration');
    return res.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error while saving configuration',
      },
    });
  }
});

/**
 * GET /api/wizard/load
 *
 * Load existing client configuration for a user
 *
 * Query params:
 * - user_id: string
 */
router.get('/load', async (req: Request, res: Response<ApiResponse<LoadClientConfigResponse>>) => {
  try {
    const { user_id } = req.query;

    if (!user_id || typeof user_id !== 'string') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'User ID is required',
        },
      });
    }

    logger.info({ userId: user_id }, 'Loading client configuration');

    const result = await wizardService.loadClientConfig(user_id);

    if (!result.success) {
      return res.status(500).json({
        success: false,
        data: result,
        error: {
          code: 'LOAD_FAILED',
          message: result.error || 'Failed to load configuration',
        },
      });
    }

    return res.json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    logger.error({ error, userId: req.query.user_id }, 'Failed to load client configuration');
    return res.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error while loading configuration',
      },
    });
  }
});

export default router;
