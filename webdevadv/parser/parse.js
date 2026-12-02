const XLSX = require('xlsx');
const { normalizeData, militaryTime } = require('./util.js')

/* 
 * HashMap of potential header names
 *
 * The file should be typically structured as 'Start', 'End', 'Movie', 'Rating', 'Auditorium',
 * But incase the file is formatted with 'Beginning', 'Finish', 'Title', 'Score', 'Aud',
 * This hashmap catches that different format and maps it to match the typical structure
 */
const headers = new Map([
  // start
  ['start', 'start'], ['begin', 'start'], ['beginning', 'start'], ['showtime', 'start'],
  // end
  ['end', 'end'], ['ending', 'end'], ['finish', 'end'],
  // auditorium
  ['auditorium', 'auditorium'], ['aud', 'auditorium'], ['screen', 'auditorium'], ['room', 'auditorium'], ['theater', 'auditorium'],
  // movie
  ['movie', 'movie'], ['title', 'movie'], ['film', 'movie'],
  // rating
  ['rating', 'rating'], ['rate', 'rating'], ['score', 'rating'],
]);

const requiredHeaderFormat = ['start', 'auditorium', 'movie']


function parseSheet(workbook) {
  // Fetch the first sheet (in Excel on the bottom-left, it shows 'Sheet1' and allows you to add other sheets)
  const firstSheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[firstSheetName];

  const spreadsheet = XLSX.utils.sheet_to_json(worksheet, { header: 1 }); // 2D array of entire spreadsheet
  console.log("spreadsheet: ");
  console.log(spreadsheet);
  const { startRow, header } = findHeaderRow(spreadsheet); // find row to start parsing from

  
  console.log('\n\nrow to start parsing from: ' + startRow);
  console.log("header", header, "\n\n"); // only contains the columns needed for the solver

  return buildJson(spreadsheet, startRow, header);
}


function buildJson(data, startRow, header) {
  if (startRow + 1 >= data.length) throw new Error('header is final row, so there is nothing to parse');

  const solverFormat = { shows: [] };

  for (let i = startRow + 1; i < data.length; i++) {
    const row = data[i];
    // skip completely empty rows
    if (!row || row.every(col =>
      col === null || col === undefined || (typeof col === 'string' && col.trim() === '')
    )) continue;

    const show = {
      id: "m" + (solverFormat.shows.length + 1),
      title: row[header.movie],
      start: militaryTime(row[header.start]),
      auditorium: row[header.auditorium],
    };
    // END and Rating are only for the printed schedule (the solver ignores them).
    // They're added only when the sheet has those columns, so other sheets parse as before.
    if (header.end !== undefined) show.end = optionalTime(row[header.end]);
    if (header.rating !== undefined) show.rating = cellText(row[header.rating]);
    solverFormat.shows.push(show);
  }
  if (!solverFormat.shows.length) throw new Error('nothing to parse after header row');
  return solverFormat;
}


function findHeaderRow(data) {
  for (let i = 0; i < data.length; i++) {
    let exclusions = new Set();
    let header = {};
    for (let j = 0; j < data[i].length; j++) {
      const normalized = normalizeData(data[i][j]);
      if (!headers.get(normalized) || exclusions.has(headers.get(normalized))) break;

      exclusions.add(headers.get(normalized));

      // stores the column index of every recognized header ('end' and 'rating' are optional)
      header[headers.get(normalized)] = j;
      if (requiredHeaderFormat.every(val => exclusions.has(val))) {
        // keep reading the rest of this row so optional columns after the required ones
        // (e.g. START, END, AUD, MOVIE, Rating) are found too; stop at the first unknown header
        for (let k = j + 1; k < data[i].length; k++) {
          const key = headers.get(normalizeData(data[i][k]));
          if (!key || exclusions.has(key)) break;
          exclusions.add(key);
          header[key] = k;
        }
        return { startRow: i, header };
      }
    }
  }
  throw new Error('Header row not found');
}


// END cells are only printed, so an unreadable one becomes blank instead of failing the whole sheet
function optionalTime(value) {
  if (value === null || value === undefined || (typeof value === 'string' && value.trim() === '')) return '';
  try {
    return militaryTime(value);
  } catch {
    return '';
  }
}


function cellText(value) {
  return value === null || value === undefined ? '' : String(value).trim();
}


// The sheet's title line: the text in the rows above the header row
// (e.g. "ROCKET SHEET COMPANY WITH LOCATION ETC"), or '' if there is none.
function readSheetTitle(workbook) {
  const worksheet = workbook.Sheets[workbook.SheetNames[0]];
  const spreadsheet = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
  const { startRow } = findHeaderRow(spreadsheet);
  return spreadsheet
    .slice(0, startRow)
    .flat()
    .filter((cell) => typeof cell === 'string' && cell.trim() !== '')
    .map((cell) => cell.trim())
    .join(' · ');
}


function main() {
  const workbook = XLSX.readFile('MovieData.xlsx', { cellDates: true });
  // const workbook = XLSX.readfile('c:/Users/.../MovieData.xlsx', { cellDates: true });
  const jsonData = parseSheet(workbook);
  console.log('JSON:\n', jsonData);
}

// Run main() only when this file is started directly (node parse.js), not when
// the app imports parseSheet. The typeof checks keep it safe in the tests,
// which load this file without a 'module' object.
if (typeof module !== 'undefined' && typeof require !== 'undefined' && require.main === module) {
  main();
}

if (typeof module !== 'undefined') {
  module.exports = { parseSheet, readSheetTitle };
}
