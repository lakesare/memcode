// Ramer–Douglas–Peucker, points are [x, y] in page pixels
const simplify = (points, epsilon) => {
  if (points.length < 3) return points;
  const [ax, ay] = points[0];
  const [bx, by] = points[points.length - 1];
  const length = Math.hypot(bx - ax, by - ay) || 1;
  let maxDistance = 0;
  let maxIndex = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const [px, py] = points[i];
    const distance = Math.abs((by - ay) * px - (bx - ax) * py + bx * ay - by * ax) / length;
    if (distance > maxDistance) {
      maxDistance = distance;
      maxIndex = i;
    }
  }
  if (maxDistance > epsilon) {
    const left = simplify(points.slice(0, maxIndex + 1), epsilon);
    const right = simplify(points.slice(maxIndex), epsilon);
    return [...left.slice(0, -1), ...right];
  } else {
    return [points[0], points[points.length - 1]];
  }
};

// text lines of a page as { x0, x1, yCenter, height, str } in fractions of the page's width/height
const getTextLines = async (pdfjs, pdfPage) => {
  const viewport = pdfPage.getViewport({ scale: 1 });
  const textContent = await pdfPage.getTextContent();
  return textContent.items
    .filter((item) => item.str && item.str.trim() && item.width > 0)
    .map((item) => {
      const tx = pdfjs.Util.transform(viewport.transform, item.transform);
      const fontHeight = Math.hypot(tx[2], tx[3]);
      return {
        x0:      tx[4] / viewport.width,
        x1:      (tx[4] + item.width * viewport.scale) / viewport.width,
        yCenter: (tx[5] - fontHeight * 0.32) / viewport.height,
        height:  fontHeight / viewport.height,
        str:     item.str
      };
    })
    .filter((line) => line.height > 0 && line.height < 0.2);
};

const rowsOf = (textLines) => {
  const rows = [];
  [...textLines].sort((a, b) => a.yCenter - b.yCenter).forEach((line) => {
    const row = rows[rows.length - 1];
    if (row && line.yCenter - row.yCenter < Math.min(row.height, line.height) * 0.5) {
      row.x0 = Math.min(row.x0, line.x0);
      row.x1 = Math.max(row.x1, line.x1);
      row.height = Math.max(row.height, line.height);
    } else {
      rows.push({ yCenter: line.yCenter, height: line.height, x0: line.x0, x1: line.x1 });
    }
  });
  return rows;
};

const segmentsOnRows = (points, textLines) => {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const rows = rowsOf(textLines).filter((row) =>
    row.x0 < maxX && row.x1 > minX && row.yCenter > minY - row.height * 0.5 && row.yCenter < maxY + row.height * 0.5
  );
  if (rows.length < 2) return [];
  const xsOfRow = rows.map(() => []);
  points.forEach(([x, y]) => {
    const nearest = rows.reduce((best, row, i) => (Math.abs(row.yCenter - y) < Math.abs(rows[best].yCenter - y) ? i : best), 0);
    if (Math.abs(rows[nearest].yCenter - y) < rows[nearest].height * 0.75) xsOfRow[nearest].push(x);
  });
  return rows
    .map((row, i) => (xsOfRow[i].length ? { row, x0: Math.min(...xsOfRow[i]), x1: Math.max(...xsOfRow[i]) } : null))
    .filter((segment) => segment && segment.x1 - segment.x0 > (maxX - minX) * 0.1);
};

// turns raw pointer points (page pixels) into stored highlights: one straight marker line per text line for a back-and-forth stroke over several lines, a straight marker line if the hand went mostly sideways, snapped onto the text line underneath when there is one
const pointsToHighlight = (rawPoints, pageWidth, pageHeight, textLines, defaultWidth) => {
  const xs = rawPoints.map((p) => p[0]);
  const ys = rawPoints.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const dx = maxX - minX;
  const dy = maxY - minY;

  if (dx < 4 && dy < 4) return [];

  let horizontalTravel = 0;
  let verticalTravel = 0;
  for (let i = 1; i < rawPoints.length; i++) {
    horizontalTravel += Math.abs(rawPoints[i][0] - rawPoints[i - 1][0]);
    verticalTravel += Math.abs(rawPoints[i][1] - rawPoints[i - 1][1]);
  }
  if (horizontalTravel > verticalTravel * 3) {
    const segments = segmentsOnRows(rawPoints.map(([x, y]) => [x / pageWidth, y / pageHeight]), textLines || []);
    if (segments.length > 1) return segments.map(({ row, x0, x1 }) => ({ points: [[x0, row.yCenter], [x1, row.yCenter]], width: row.height * 1.35 }));
  }

  const ifStraight = dy < Math.max(14, dx * 0.22);
  if (ifStraight) {
    const meanY = ys.reduce((a, b) => a + b, 0) / ys.length / pageHeight;
    const x0 = minX / pageWidth;
    const x1 = maxX / pageWidth;
    const candidates = (textLines || []).filter((line) =>
      Math.abs(line.yCenter - meanY) < line.height * 0.9 &&
      line.x0 < x1 && line.x1 > x0
    );
    let y = meanY;
    let width = defaultWidth;
    if (candidates.length > 0) {
      const closest = candidates.reduce((best, line) =>
        (Math.abs(line.yCenter - meanY) < Math.abs(best.yCenter - meanY) ? line : best)
      );
      y = closest.yCenter;
      width = closest.height * 1.35;
    }
    return [{ points: [[x0, y], [x1, y]], width }];
  } else {
    const simplified = simplify(rawPoints, 1.5);
    return [{
      points: simplified.map(([x, y]) => [x / pageWidth, y / pageHeight]),
      width: defaultWidth
    }];
  }
};

// [claude comment] glides in the margin right of the text are stored as highlights with this colour: points are [[0, top], [0, bottom]] of the read lines
const READ_MARK_COLOR = 'read';
// [claude comment] picked in the marker colour menu, strokes with it remove whatever they pass over
const ERASER_COLOR = 'erase';
const PAGE_EDGE_SNAP = 0.015;

// snaps a glide in the margin (y fractions of the page) onto whole text lines, then joins it with read marks it touches; returns { top, bottom, mergedIds }
const toReadMark = (minY, maxY, textLines, spacing, readMarks) => {
  const lines = textLines.filter((line) => line.x1 - line.x0 > 0.01);
  // [claude comment] a line counts as read once the pen has passed its middle
  const rows = lines.filter((line) => line.yCenter >= minY && line.yCenter <= maxY);
  const lineTop = (line) => line.yCenter - line.height * 0.75;
  const lineBottom = (line) => line.yCenter + line.height * 0.55;
  // [claude comment] an end inside the text snaps to a whole line, an end above or below all the text stays where the pen was
  const textTop = lines.length ? Math.min(...lines.map(lineTop)) : 0;
  const textBottom = lines.length ? Math.max(...lines.map(lineBottom)) : 1;
  // [claude comment] ...and so does an end in a big empty stretch (like the space between the last paragraph and a page number far below it), rather than jumping back to the last line it passed
  const passedTop = rows.length ? Math.min(...rows.map(lineTop)) : null;
  const passedBottom = rows.length ? Math.max(...rows.map(lineBottom)) : null;
  let top = minY < textTop || !rows.length || passedTop - minY > spacing * 1.5 ? minY : passedTop;
  let bottom = maxY > textBottom || !rows.length || maxY - passedBottom > spacing * 1.5 ? maxY : passedBottom;
  const mergedIds = [];
  readMarks.forEach((mark) => {
    const markTop = mark.points[0][1];
    const markBottom = mark.points[1][1];
    if (markTop < bottom + spacing * 0.9 && markBottom > top - spacing * 0.9) {
      top = Math.min(top, markTop);
      bottom = Math.max(bottom, markBottom);
      mergedIds.push(mark.id);
    }
  });
  return { top: top < PAGE_EDGE_SNAP ? 0 : top, bottom: bottom > 1 - PAGE_EDGE_SNAP ? 1 : bottom, mergedIds };
};

const WORD_CHAR = /[\p{L}\p{N}'’-]/u;

// [claude comment] the word at a point of the page (fractions of its width/height) as { x0, x1, yCenter, height }, its edges estimated from where its letters fall along the line; null off the text
const wordAt = (textLines, x, y) => {
  const line = textLines
    .filter((one) => one.str && x >= one.x0 && x <= one.x1 && Math.abs(one.yCenter - y) < one.height * 0.9)
    .sort((a, b) => Math.abs(a.yCenter - y) - Math.abs(b.yCenter - y))[0];
  if (!line) return null;
  const length = line.str.length;
  const index = Math.min(length - 1, Math.floor((x - line.x0) / Math.max(1e-6, line.x1 - line.x0) * length));
  if (!WORD_CHAR.test(line.str[index])) return null;
  let start = index;
  while (start > 0 && WORD_CHAR.test(line.str[start - 1])) start--;
  let end = index + 1;
  while (end < length && WORD_CHAR.test(line.str[end])) end++;
  const width = line.x1 - line.x0;
  return { x0: line.x0 + width * start / length, x1: line.x0 + width * end / length, yCenter: line.yCenter, height: line.height };
};

const highlightToPathD = (points, viewWidth, viewHeight) =>
  points.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${(x * viewWidth).toFixed(1)} ${(y * viewHeight).toFixed(1)}`).join(' ');

export { simplify, getTextLines, pointsToHighlight, highlightToPathD, toReadMark, wordAt, READ_MARK_COLOR, ERASER_COLOR };
