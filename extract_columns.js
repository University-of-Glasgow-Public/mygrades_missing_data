const mysql = require('mysql2/promise');
const fs = require('fs');
const path = require('path');

// 1. Database Configuration
const dbConfig = {
  host: 'localhost',
  port: 3309,
  user: 'root',
  password: 'purple',
  database: 'mygrades'
};

// 2. Output File Configuration
const OUTPUT_FILE = path.join(__dirname, 'restore_missing_rows.sql');

async function generateMissingInsertsToFile() {
  let connection;
  // Create a writable stream to save data efficiently
  const writeStream = fs.createWriteStream(OUTPUT_FILE, { encoding: 'utf8' });

  try {
    connection = await mysql.createConnection(dbConfig);

    // 3. Query missing rows
    const query = `
      SELECT b.* 
      FROM backup_column b
      LEFT JOIN mdl_local_gugrades_column m ON b.id = m.id
      WHERE m.id IS NULL
    `;

    console.log('Fetching missing records...');
    const [rows] = await connection.query(query);

    if (rows.length === 0) {
      console.log('No missing rows found. File will be empty.');
      writeStream.write('-- No missing rows found.\n');
      return;
    }

    console.log(`Found ${rows.length} missing rows. Writing to ${OUTPUT_FILE}...`);
    writeStream.write(`-- Found ${rows.length} missing rows\n\n`);

    // 4. Process and write rows to the stream
    rows.forEach(row => {
      const escapedOther = connection.escape(row.other);
      const escapedGradetype = connection.escape(row.gradetype);

      const insertStatement = `INSERT INTO mdl_local_gugrades_column (id, courseid, gradeitemid, gradetype, other, points) VALUES (${row.id}, ${row.courseid}, ${row.gradeitemid}, ${escapedGradetype}, ${escapedOther}, ${row.points});\n`;
      
      writeStream.write(insertStatement);
    });

    console.log('File successfully created!');

  } catch (error) {
    console.error('Error executing script:', error);
  } finally {
    // 5. Clean up stream and database connection
    writeStream.end();
    if (connection) {
      await connection.end();
    }
  }
}

generateMissingInsertsToFile();
