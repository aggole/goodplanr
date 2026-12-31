
import type { NextApiRequest, NextApiResponse } from 'next';
import { generateCustomPlannerPdf, CustomPlannerOptions } from '../../lib/planner';
import { sendPdf } from '../../lib/send-pdf';
import { checkAccess } from '../../lib/license';
import { PLANNER_YEAR } from '../../lib/planner-config';
import fs from 'fs';
import path from 'path';

export default async function handler(
    req: NextApiRequest,
    res: NextApiResponse
) {
    if (req.method !== 'POST') {
        res.status(405).send({ message: 'Only POST requests allowed' });
        return;
    }

    const { startDay, weeklyLayout, dailyLayout, holidaySettings, licenseKey } = req.body;
    const year = PLANNER_YEAR;

    // Only paying customers (Lemon Squeezy license key or access code) can download
    const access = await checkAccess(licenseKey);
    if (!access.valid) {
        res.status(401).json({ error: access.error || 'Invalid license key' });
        return;
    }

    try {
        // Load the saved config for Classic planner (if exists)
        let config: CustomPlannerOptions['config'] = {
            monthly: [],
            weekly: [],
            daily: [],
            global: []
        };

        const configDir = path.join(process.cwd(), 'config');
        const savedConfigPath = path.join(configDir, 'classic_config.json');
        if (fs.existsSync(savedConfigPath)) {
            const savedData = JSON.parse(fs.readFileSync(savedConfigPath, 'utf8'));
            if (savedData.placeholders) {
                config = {
                    ...config,
                    ...savedData.placeholders
                };
            }
        }

        const options: CustomPlannerOptions = {
            year,
            startDay: startDay || 'Monday',
            weeklyLayout: weeklyLayout || 'vertical', // Default to vertical
            dailyLayout: dailyLayout || 'grid', // Default to grid
            config,
            scope: 'full',
            holidaySettings,
            extras: {
                grid: { count: 1 },
                dot: { count: 1 },
                line: { count: 1 },
                blank: { count: 1 }
            }
        };

        console.log('=== PDF GENERATION START ===');
        const pdfBytes = await generateCustomPlannerPdf(options);
        console.log(`PDF generated: ${(pdfBytes.length / 1024 / 1024).toFixed(2)}MB`);


        // Build filename with year, start day, and holiday country
        const startDayShort = (startDay || 'Monday') === 'Monday' ? 'Mon' : 'Sun';
        const holidayCode = holidaySettings?.countryCode || 'NoHoliday';
        const filename = `classic_planner_${year}_${startDayShort}_${holidayCode}.pdf`;

        await sendPdf(res, pdfBytes, filename);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Error generating PDF' });
    }
}
