import { CSVRowData } from "./types";

/**
 * Parses CSV text into structured data with fields
 * Handles: Team Number mapping, numeric detection, Picklist Order initialization
 */
export const parseCSV = (csvText: string): { data: CSVRowData[], fields: string[] } => {
    const lines = csvText.trim().split('\n');

    if (lines.length < 2) {
        throw new Error("CSV must have at least a header row and one data row");
    }

    // Parse headers
    let headers = lines[0].split(',').map(h => h.trim());

    // Find the team number column index
    const teamNumberIndex = headers.findIndex(h =>
        h.toLowerCase() === 'team number' || h.toLowerCase() === 'team'
    );

    if (teamNumberIndex === -1) {
        throw new Error("CSV must have a 'Team Number' or 'Team' column");
    }

    // Remove duplicate "Team" column if both "Team Number" and "Team" exist
    const hasTeamNumber = headers.some(h => h.toLowerCase() === 'team number');
    const hasTeam = headers.some(h => h.toLowerCase() === 'team');

    if (hasTeamNumber && hasTeam) {
        // Keep Team Number, remove Team
        headers = headers.filter(h => h.toLowerCase() !== 'team' || h.toLowerCase() === 'team number');
    }

    // Map "Team Number" to "Team" for display
    const displayHeaders = headers.map(h => h === 'Team Number' ? 'Team' : h);

    // Add "Picklist Order" as the first field, then Team, then other fields
    // Filter out Team Number from other positions
    const otherFields = displayHeaders.filter(h => h.toLowerCase() !== 'team' && h.toLowerCase() !== 'team number');
    const fieldsWithPicklistOrder = ['Picklist Order', 'Team', ...otherFields];

    // Parse data rows
    const data: CSVRowData[] = [];
    const seenTeams = new Set<number>();
    let picklistOrder = 1;

    for (let i = 1; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;

        const cells = line.split(',').map(c => c.trim());

        if (cells.length !== headers.length) continue;

        // Get team number
        const teamNumber = parseInt(cells[teamNumberIndex]);
        if (Number.isNaN(teamNumber) || teamNumber <= 0 || seenTeams.has(teamNumber)) {
            continue;
        }

        seenTeams.add(teamNumber);

        // Create row object with dynamic properties
        const row: CSVRowData = { teamNumber, picklistOrder: picklistOrder++ };

        headers.forEach((header, index) => {
            if (index === teamNumberIndex) return; // Skip team number, already added
            if (header.toLowerCase() === 'team') return; // Skip duplicate team column

            const value = cells[index];
            const numValue = parseFloat(value);

            // Store as number if valid, otherwise as string
            const key = header.toLowerCase().replace(/\s+/g, '');
            row[key] = !Number.isNaN(numValue) ? numValue : value;
        });

        data.push(row);
    }

    return { data, fields: fieldsWithPicklistOrder };
};
