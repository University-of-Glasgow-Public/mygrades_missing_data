const mysql = require('mysql2');
const fs = require('fs');
const path = require('path');

// 1. Database Connection Configuration (Docker Port 3309)
const connection = mysql.createConnection({
    host: 'localhost',
    port: 3309,
    user: 'root',
    password: 'purple',
    database: 'mygrades'
});

const outputFilePath = path.join(__dirname, 'restore_missing_grades.sql');
const writeStream = fs.createWriteStream(outputFilePath, { flags: 'w', encoding: 'utf8' });

console.log('Connecting to database...');

// Pre-append safety modes to force MySQL to honor explicit IDs (even 0)
writeStream.write("SET @@session.sql_mode = CONCAT(@@session.sql_mode, ',NO_AUTO_VALUE_ON_ZERO');\n");
writeStream.write("SET FOREIGN_KEY_CHECKS = 0;\n");
writeStream.write("SET UNIQUE_CHECKS = 0;\n\n");

// 2. Optimized Analysis Query (Matching safely by ID)
const queryText = `
    SELECT 
        bg.*, 
        CASE 
            WHEN bg.iscurrent = 1 AND newer_main.id IS NOT NULL THEN 0 
            ELSE bg.iscurrent 
        END AS safe_iscurrent
    FROM backup_grade bg
    -- 1. Identify records completely missing from the main table by ID
    LEFT JOIN mdl_local_gugrades_grade mg ON mg.id = bg.id
    -- 2. Look for a matching record in the main table that is NEWER (higher ID)
    LEFT JOIN mdl_local_gugrades_grade newer_main ON newer_main.gradeitemid = bg.gradeitemid 
                                                 AND newer_main.userid = bg.userid 
                                                 AND newer_main.gradetype = bg.gradetype
                                                 AND newer_main.id > bg.id
    WHERE mg.id IS NULL;
`;

// Helper to escape strings properly for SQL
function escapeString(val) {
    if (val === null || val === undefined) return 'NULL';
    return "'" + String(val).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}

// 3. Execute and Stream Results to File
connection.query(queryText)
    .on('result', (row) => {
        const rawgrade = row.rawgrade !== null ? row.rawgrade : 'NULL';
        const convertedgrade = row.convertedgrade !== null ? row.convertedgrade : 'NULL';
        const weightedgrade = row.weightedgrade !== null ? row.weightedgrade : 'NULL';
        const normalisedweight = row.normalisedweight !== null ? row.normalisedweight : 'NULL';
        const auditcomment = row.auditcomment !== null ? escapeString(row.auditcomment) : 'NULL';
        const admingrade = row.admingrade !== null ? escapeString(row.admingrade) : 'NULL';

        // Outputs using the safe_iscurrent flag calculation and original row.id
        const sqlLine = `INSERT INTO mdl_local_gugrades_grade (id, courseid, gradeitemid, userid, points, rawgrade, convertedgrade, admingrade, displaygrade, weightedgrade, gradetype, columnid, iscurrent, iserror, isprovisional, notavailable, auditby, audittimecreated, auditcomment, dropped, catoverride, normalisedweight) VALUES (${row.id}, ${row.courseid}, ${row.gradeitemid}, ${row.userid}, ${row.points}, ${rawgrade}, ${convertedgrade}, ${admingrade}, ${escapeString(row.displaygrade)}, ${weightedgrade}, ${escapeString(row.gradetype)}, ${row.columnid}, ${row.safe_iscurrent}, ${row.iserror}, ${row.isprovisional}, ${row.notavailable}, ${row.auditby}, ${row.audittimecreated}, ${auditcomment}, ${row.dropped}, ${row.catoverride}, ${normalisedweight});\n`;
        
        writeStream.write(sqlLine);
    })
    .on('end', () => {
        // Post-append settings restoration
        writeStream.write("\nSET FOREIGN_KEY_CHECKS = 1;\n");
        writeStream.write("SET UNIQUE_CHECKS = 1;\n");
        
        writeStream.end();
        connection.end();
        console.log(`Success! File generated at: ${outputFilePath}`);
    })
    .on('error', (err) => {
        console.error('Database Error:', err);
    });

