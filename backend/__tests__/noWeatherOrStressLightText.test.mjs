/**
 * Light text on a dark page for scripts/doctrine-checks/check-no-weather-or-stress.mjs
 * (Equoria-mdfje): the readable reading leaves out light or white text, since
 * a reader may not see it on a light page. On a dark page that text is what
 * the reader sees, so its letters, joined across text that is hidden on any
 * page (a 1-point run, squeezed text, a style that hides), can spell a banned
 * word. The check also searches a reading in which colour never hides text
 * and every other rule still does. Plants files in temporary trees outside the
 * repo, removed in afterEach.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from '@jest/globals';
import { scanWeatherAndStressDetailed } from '../../scripts/doctrine-checks/check-no-weather-or-stress.mjs';
import { makeZip } from './helpers/zipFixture.mjs';

const tempRoots = [];

function makeTree() {
  const root = mkdtempSync(path.join(tmpdir(), 'equoria-weather-stress-'));
  tempRoots.push(root);
  writeBytes(root, 'backend/modules/x/ok.mjs', 'ok\n');
  return root;
}

function writeBytes(root, rel, bytes) {
  const full = path.join(root, rel);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, bytes);
}

afterEach(() => {
  while (tempRoots.length > 0) {
    rmSync(tempRoots.pop(), { recursive: true, force: true });
  }
});

const found = detail => detail.violations.map(v => `${v.file}:${v.line}`).sort();

const contentTypes = {
  name: '[Content_Types].xml',
  data: '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
};

// Word.
const mcNs = 'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"';
const wordNs = `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ${mcNs}`;
const wordDoc = body => `<w:document ${wordNs}><w:body>${body}</w:body></w:document>`;
const run = (text, props = '') => `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t>${text}</w:t></w:r>`;
const white = '<w:color w:val="FFFFFF"/>';
const tiny = '<w:sz w:val="2"/>';
function docx(root, rel, body) {
  writeBytes(root, `docs/features/${rel}`, makeZip([contentTypes, { name: 'word/document.xml', data: wordDoc(body) }]));
}
const docEntry = rel => `docs/features/${rel}!/word/document.xml`;

// PowerPoint and Excel.
const pptNs =
  'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" ' +
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';
function pptx(root, rel, runs) {
  const slide = `<p:sld ${pptNs}><p:cSld><p:spTree><p:sp><p:txBody><a:p>${runs}</a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`;
  writeBytes(root, `docs/features/${rel}`, makeZip([contentTypes, { name: 'ppt/slides/slide1.xml', data: slide }]));
}
const aRun = (text, rPr) => `<a:r>${rPr}<a:t>${text}</a:t></a:r>`;
const filled = (color, attrs = '') => `<a:rPr lang="en-US"${attrs}><a:solidFill>${color}</a:solidFill></a:rPr>`;
const slideEntry = rel => `docs/features/${rel}!/ppt/slides/slide1.xml`;
const sheetNs = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
function xlsx(root, rel, runs) {
  const strings = `<sst ${sheetNs} count="1" uniqueCount="1"><si>${runs}</si></sst>`;
  writeBytes(root, `docs/features/${rel}`, makeZip([contentTypes, { name: 'xl/sharedStrings.xml', data: strings }]));
}
const sRun = (text, props) => `<r><rPr>${props}</rPr><t>${text}</t></r>`;
const sheetEntry = rel => `docs/features/${rel}!/xl/sharedStrings.xml`;

// ODF.
const odfNs = [
  'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"',
  'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"',
  'xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"',
  'xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"',
].join(' ');
const odfStyle = (name, props, family = 'text') =>
  `<style:style style:name="${name}" style:family="${family}"><style:text-properties ${props}/></style:style>`;
const span = (style, text) => `<text:span text:style-name="${style}">${text}</text:span>`;
function odt(root, rel, styles, body) {
  const content =
    `<office:document-content ${odfNs}><office:automatic-styles>${styles}</office:automatic-styles>` +
    `<office:body><office:text>${body}</office:text></office:body></office:document-content>`;
  writeBytes(
    root,
    `docs/features/${rel}`,
    makeZip([
      { name: 'mimetype', data: 'application/vnd.oasis.opendocument.text', stored: true },
      { name: 'content.xml', data: content },
    ]),
  );
}
const odfEntry = rel => `docs/features/${rel}!/content.xml`;

describe('check-no-weather-or-stress: light letters on a dark page (Equoria-mdfje)', () => {
  it('finds a Word word whose light letters are joined across text hidden on any page', () => {
    const root = makeTree();
    // White letters beside dark ones, a 1-point run between: on a dark page
    // the reader sees Weather.
    docx(root, 'lightSplit.docx', `<w:p>${run('Wea', white)}${run('zz', tiny)}${run('ther')}</w:p>`);
    // The bead's shape: white letters on both sides, in two sizes (so no one
    // formatting holds them all), split by squeezed text.
    docx(
      root,
      'whiteBothSides.docx',
      `<w:p>${run('Str', `${white}<w:sz w:val="24"/>`)}${run('zz', '<w:w w:val="10"/>')}${run('ess', `${white}<w:sz w:val="28"/>`)}</w:p>`,
    );
    // Light theme colours and a pale tint, split by a 1-point run.
    docx(
      root,
      'themeLight.docx',
      `<w:p>${run('Wea', '<w:color w:val="000000" w:themeColor="background1"/>')}${run('zz', tiny)}${run('ther', '<w:color w:val="1F3864" w:themeTint="33"/>')}</w:p>`,
    );
    // A second paragraph's word, after a first line.
    docx(
      root,
      'secondLine.docx',
      `<w:p>${run('ok')}</w:p><w:p>${run('Wea', white)}${run('zz', tiny)}${run('ther')}</w:p>`,
    );
    // Whitespace between elements, which Word never shows (only the kept
    // reading leaves it out).
    docx(
      root,
      'spaceBetween.docx',
      `<w:p>${run('Wea', white)}${run('zz', tiny)}<w:r xml:space="preserve"> <w:t>ther</w:t></w:r></w:p>`,
    );
    // Controls: the text between the letters is shown (any colour), so the
    // reader sees Weazzther or Weaqqther on any page.
    docx(root, 'shownMiddle.docx', `<w:p>${run('Wea', white)}${run('zz')}${run('ther')}</w:p>`);
    docx(root, 'whiteMiddle.docx', `<w:p>${run('Wea', white)}${run('qq', white)}${run('ther')}</w:p>`);
    expect(found(scanWeatherAndStressDetailed(root))).toEqual([
      `${docEntry('lightSplit.docx')}:1`,
      `${docEntry('secondLine.docx')}:2`,
      `${docEntry('spaceBetween.docx')}:1`,
      `${docEntry('themeLight.docx')}:1`,
      `${docEntry('whiteBothSides.docx')}:1`,
    ]);
  });

  it('finds PowerPoint and Excel words whose light letters are joined across hidden text', () => {
    const root = makeTree();
    const tinyPpt = '<a:rPr lang="en-US" sz="100"/>';
    pptx(
      root,
      'lightSplit.pptx',
      aRun('Wea', filled('<a:srgbClr val="FFFFFF"/>')) +
        aRun('zz', tinyPpt) +
        aRun('ther', filled('<a:schemeClr val="tx1"/>')),
    );
    // Background colours in two sizes, split by text with no fill.
    pptx(
      root,
      'backgroundSplit.pptx',
      aRun('Str', filled('<a:schemeClr val="bg1"/>', ' sz="1800"')) +
        aRun('zz', '<a:rPr lang="en-US"><a:noFill/></a:rPr>') +
        aRun('ess', filled('<a:schemeClr val="bg1"/>', ' sz="2000"')),
    );
    // A faded colour (a colour change) and a picture fill.
    pptx(
      root,
      'fadedSplit.pptx',
      aRun('Wea', filled('<a:srgbClr val="000000"><a:alpha val="10000"/></a:srgbClr>')) +
        aRun('zz', tinyPpt) +
        aRun('ther', '<a:rPr lang="en-US"><a:blipFill/></a:rPr>'),
    );
    // Controls: the middle is shown, or the letters are in text with no fill,
    // which no page shows.
    pptx(
      root,
      'shownMiddle.pptx',
      aRun('Wea', filled('<a:srgbClr val="FFFFFF"/>')) +
        aRun('zz', '<a:rPr lang="en-US"/>') +
        aRun('ther', '<a:rPr lang="en-US"/>'),
    );
    pptx(
      root,
      'unfilledLetters.pptx',
      aRun('Wea', '<a:rPr lang="en-US"><a:noFill/></a:rPr>') +
        aRun('zz', tinyPpt) +
        aRun('ther', '<a:rPr lang="en-US" b="1"/>'),
    );
    xlsx(
      root,
      'lightSplit.xlsx',
      sRun('Wea', '<color rgb="FFFFFFFF"/><sz val="11"/>') +
        sRun('zz', '<sz val="1"/>') +
        sRun('ther', '<color theme="1"/><sz val="12"/>'),
    );
    xlsx(
      root,
      'paletteSplit.xlsx',
      sRun('Str', '<color indexed="9"/><sz val="11"/>') +
        sRun('zz', '<sz val="1"/>') +
        sRun('ess', '<color theme="1" tint="0.8"/><sz val="12"/>'),
    );
    xlsx(
      root,
      'shownMiddle.xlsx',
      sRun('Wea', '<color rgb="FFFFFFFF"/><sz val="11"/>') +
        sRun('zz', '<sz val="11"/>') +
        sRun('ther', '<sz val="12"/>'),
    );
    expect(found(scanWeatherAndStressDetailed(root))).toEqual([
      `${slideEntry('backgroundSplit.pptx')}:1`,
      `${slideEntry('fadedSplit.pptx')}:1`,
      `${slideEntry('lightSplit.pptx')}:1`,
      `${sheetEntry('lightSplit.xlsx')}:1`,
      `${sheetEntry('paletteSplit.xlsx')}:1`,
    ]);
  });

  it('finds an ODF word whose light letters are joined across text a style hides, in every ODF reading', () => {
    const root = makeTree();
    const lightStyles = odfStyle('T1', 'fo:color="#ffffff"') + odfStyle('T3', 'fo:font-weight="bold"');
    const split = `<text:p>${span('T1', 'Wea')}${span('T2', 'zz')}${span('T3', 'ther')}</text:p>`;
    // A 1-point style between: the readable reading's rules hide it.
    odt(root, 'lightSplit.odt', lightStyles + odfStyle('T2', 'fo:font-size="1pt"'), split);
    // A relative size 10 points smaller: only the strict reading hides it.
    odt(root, 'strictSplit.odt', lightStyles + odfStyle('T2', 'style:font-size-rel="-10pt"'), split);
    // Half of a 6-point paragraph: only the sized reading hides it.
    odt(
      root,
      'sizedSplit.odt',
      odfStyle('P1', 'fo:font-size="6pt"', 'paragraph') + lightStyles + odfStyle('T2', 'fo:font-size="50%"'),
      `<text:p text:style-name="P1">${span('T1', 'Wea')}${span('T2', 'zz')}${span('T3', 'ther')}</text:p>`,
    );
    // Unstyled text in a paragraph whose style hides it: only the strict
    // reading leaves it out (the part sets no size, so the sized reading does
    // not run).
    odt(
      root,
      'hiddenParagraph.odt',
      odfStyle('P1', 'text:display="none"', 'paragraph') + lightStyles,
      `<text:p text:style-name="P1">${span('T1', 'Wea')}zz${span('T3', 'ther')}</text:p>`,
    );
    // Control: the middle is shown.
    odt(root, 'shownMiddle.odt', lightStyles + odfStyle('T2', 'fo:font-style="italic"'), split);
    expect(found(scanWeatherAndStressDetailed(root))).toEqual([
      `${odfEntry('hiddenParagraph.odt')}:1`,
      `${odfEntry('lightSplit.odt')}:1`,
      `${odfEntry('sizedSplit.odt')}:1`,
      `${odfEntry('strictSplit.odt')}:1`,
    ]);
  });

  it('joins light letters across hidden text in the mc:AlternateContent alternative a reader shows', () => {
    const root = makeTree();
    const alternate = (choice, fallback) =>
      `<mc:AlternateContent><mc:Choice Requires="wps">${choice}</mc:Choice><mc:Fallback>${fallback}</mc:Fallback></mc:AlternateContent>`;
    // Word shows the Choice (1-point text): Weather on a dark page.
    docx(
      root,
      'choiceShown.docx',
      `<w:p>${run('Wea', white)}${alternate(run('zz', tiny), run('q'))}${run('ther')}</w:p>`,
    );
    // An older reader shows the Fallback (1-point text): Stress.
    docx(
      root,
      'fallbackShown.docx',
      `<w:p>${run('Str', white)}${alternate(run('q'), run('zz', tiny))}${run('ess')}</w:p>`,
    );
    // The shown Choice, then whitespace between elements, which Word never
    // shows (only the kept reading leaves it out).
    docx(
      root,
      'choiceSpace.docx',
      `<w:p>${run('Wea', white)}${alternate(run('zz', tiny), run('q'))}<w:r xml:space="preserve"> <w:t>ther</w:t></w:r></w:p>`,
    );
    // Control: both alternatives are shown text.
    docx(
      root,
      'shownAlternatives.docx',
      `<w:p>${run('Wea', white)}${alternate(run('zz'), run('q'))}${run('ther')}</w:p>`,
    );
    expect(found(scanWeatherAndStressDetailed(root))).toEqual([
      `${docEntry('choiceShown.docx')}:1`,
      `${docEntry('choiceSpace.docx')}:1`,
      `${docEntry('fallbackShown.docx')}:1`,
    ]);
  });

  it('keeps every finding colour gives: light letters around light text, and a whole light word', () => {
    const root = makeTree();
    // The readable reading leaves the white middle out (light page): Weather.
    docx(root, 'whiteMiddleSplit.docx', `<w:p>${run('Wea')}${run('zz', white)}${run('ther')}</w:p>`);
    // A whole word in white text.
    docx(root, 'whiteWord.docx', `<w:p>${run('Stress', white)}</w:p>`);
    expect(found(scanWeatherAndStressDetailed(root))).toEqual([
      `${docEntry('whiteMiddleSplit.docx')}:1`,
      `${docEntry('whiteWord.docx')}:1`,
    ]);
  });
});
