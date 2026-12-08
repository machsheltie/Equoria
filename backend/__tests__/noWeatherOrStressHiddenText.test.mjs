/**
 * Hidden and unreadable text in office documents for
 * scripts/doctrine-checks/check-no-weather-or-stress.mjs (Equoria-9bi5e): a
 * banned word inside text a Word character style hides, ODF hidden text, or
 * white or 1-point text is searched like shown text; and a banned word whose
 * shown letters are split by such text (Wea<hidden>zz</hidden>ther, which a
 * reader sees as Weather) is found. Plants files in temporary trees outside
 * the repo, removed in afterEach.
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

const wordNs = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const contentTypes = {
  name: '[Content_Types].xml',
  data: '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
};
// A character style that hides its text, and a paragraph style that hides the
// text of its paragraphs (both in word/styles.xml, which the check does not
// resolve).
const wordStyles = {
  name: 'word/styles.xml',
  data:
    `<w:styles ${wordNs}>` +
    '<w:style w:type="character" w:styleId="Gone"><w:rPr><w:vanish/></w:rPr></w:style>' +
    '<w:style w:type="character" w:styleId="Strong"><w:rPr><w:b/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="HidePara"><w:rPr><w:vanish/></w:rPr></w:style>' +
    '</w:styles>',
};
const wordDoc = body => `<w:document ${wordNs}><w:body>${body}</w:body></w:document>`;
const run = (text, props = '') => `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t>${text}</w:t></w:r>`;
// "Wea" and "ther" shown, "zz" between them formatted with `middle`.
const splitWord = (middle, outer = '') => `<w:p>${run('Wea', outer)}${run('zz', middle)}${run('ther', outer)}</w:p>`;

function docx(root, rel, body) {
  writeBytes(
    root,
    `docs/features/${rel}`,
    makeZip([contentTypes, wordStyles, { name: 'word/document.xml', data: wordDoc(body) }]),
  );
}

const odfNs = [
  'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"',
  'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"',
  'xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"',
  'xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"',
].join(' ');
// An automatic text style named T1 with the given text properties.
const odfStyle = props =>
  `<style:style style:name="T1" style:family="text"><style:text-properties ${props}/></style:style>`;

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

describe('check-no-weather-or-stress: hidden and unreadable office text (Equoria-9bi5e)', () => {
  it('searches a banned word in hidden, white or 1-point text exactly like shown text', () => {
    // The check already finds these (no change was needed): hiding a whole
    // word never helps, because every reading includes hidden text.
    const root = makeTree();
    docx(root, 'styleHidden.docx', `<w:p>${run('weather', '<w:rStyle w:val="Gone"/>')}</w:p>`);
    docx(root, 'vanish.docx', `<w:p>${run('stress', '<w:vanish/>')}</w:p>`);
    docx(root, 'white.docx', `<w:p>${run('weather', '<w:color w:val="FFFFFF"/>')}</w:p>`);
    docx(root, 'tiny.docx', `<w:p>${run('stress', '<w:sz w:val="2"/><w:szCs w:val="2"/>')}</w:p>`);
    odt(
      root,
      'hiddenText.odt',
      '',
      '<text:p><text:hidden-text text:condition="ooow:1" text:string-value="calm">weather</text:hidden-text></text:p>',
    );
    odt(
      root,
      'displayNone.odt',
      odfStyle('text:display="none"'),
      '<text:p><text:span text:style-name="T1">stress</text:span></text:p>',
    );
    odt(
      root,
      'whiteOdf.odt',
      odfStyle('fo:color="#ffffff"'),
      '<text:p><text:span text:style-name="T1">weather</text:span></text:p>',
    );
    odt(
      root,
      'tinyOdf.odt',
      odfStyle('fo:font-size="1pt"'),
      '<text:p><text:span text:style-name="T1">stress</text:span></text:p>',
    );
    expect(found(scanWeatherAndStressDetailed(root))).toEqual([
      'docs/features/displayNone.odt!/content.xml:1',
      'docs/features/hiddenText.odt!/content.xml:1',
      'docs/features/styleHidden.docx!/word/document.xml:1',
      'docs/features/tiny.docx!/word/document.xml:1',
      'docs/features/tinyOdf.odt!/content.xml:1',
      'docs/features/vanish.docx!/word/document.xml:1',
      'docs/features/white.docx!/word/document.xml:1',
      'docs/features/whiteOdf.odt!/content.xml:1',
    ]);
  });

  it('finds a word whose shown letters are split by text a Word character or paragraph style hides', () => {
    const root = makeTree();
    // Plain letters around a run in the hiding character style.
    docx(root, 'styleSplit.docx', splitWord('<w:rStyle w:val="Gone"/>'));
    // The shown letters carry a style too.
    docx(root, 'bothStyled.docx', splitWord('<w:rStyle w:val="Gone"/>', '<w:rStyle w:val="Strong"/>'));
    // The paragraph style hides every run; the shown letters turn hiding off.
    docx(
      root,
      'paraHidden.docx',
      `<w:p><w:pPr><w:pStyle w:val="HidePara"/></w:pPr>${run('Str', '<w:vanish w:val="0"/>')}${run('zz')}${run('ess', '<w:vanish w:val="0"/>')}</w:p>`,
    );
    // Text that is still shown keeps the letters apart.
    docx(root, 'shownBold.docx', splitWord('<w:i/>', '<w:b/>'));
    docx(
      root,
      'twoParas.docx',
      `<w:p>${run('Wea')}</w:p><w:p>${run('zz', '<w:rStyle w:val="Gone"/>')}${run('ther')}</w:p>`,
    );
    expect(found(scanWeatherAndStressDetailed(root))).toEqual([
      'docs/features/bothStyled.docx!/word/document.xml:1',
      'docs/features/paraHidden.docx!/word/document.xml:1',
      'docs/features/styleSplit.docx!/word/document.xml:1',
    ]);
  });

  it('finds a word whose shown letters are split by white, 1-point, web-hidden or squeezed Word text', () => {
    const root = makeTree();
    docx(root, 'white.docx', splitWord('<w:color w:val="FFFFFF"/>'));
    docx(root, 'themeWhite.docx', splitWord('<w:color w:val="auto" w:themeColor="background1"/>'));
    docx(root, 'tiny.docx', splitWord('<w:sz w:val="2"/><w:szCs w:val="2"/>'));
    docx(root, 'webHidden.docx', splitWord('<w:webHidden/>'));
    docx(root, 'scaled.docx', splitWord('<w:w w:val="1"/>'));
    // The shown letters are coloured or sized as well.
    docx(root, 'whiteOnBlack.docx', splitWord('<w:color w:val="FFFFFF"/>', '<w:color w:val="000000"/>'));
    docx(root, 'tinyInLarge.docx', splitWord('<w:sz w:val="1"/>', '<w:sz w:val="28"/>'));
    // A dark middle run is shown; its letters keep the word apart when the
    // shown letters are formatted the same way.
    docx(root, 'darkMiddle.docx', splitWord('<w:color w:val="000000"/>', '<w:color w:val="000000"/>'));
    expect(found(scanWeatherAndStressDetailed(root))).toEqual([
      'docs/features/scaled.docx!/word/document.xml:1',
      'docs/features/themeWhite.docx!/word/document.xml:1',
      'docs/features/tiny.docx!/word/document.xml:1',
      'docs/features/tinyInLarge.docx!/word/document.xml:1',
      'docs/features/webHidden.docx!/word/document.xml:1',
      'docs/features/white.docx!/word/document.xml:1',
      'docs/features/whiteOnBlack.docx!/word/document.xml:1',
    ]);
  });

  it('finds a word whose shown letters are split by moved-away text, a hidden break, a text box or a hidden paragraph mark', () => {
    const root = makeTree();
    docx(
      root,
      'moveFrom.docx',
      `<w:p>${run('Wea')}<w:moveFrom w:id="1" w:author="a">${run('zz')}</w:moveFrom>${run('ther')}</w:p>`,
    );
    docx(
      root,
      'hiddenBreak.docx',
      `<w:p>${run('Wea')}<w:r><w:rPr><w:vanish/></w:rPr><w:br/></w:r>${run('ther')}</w:p>`,
    );
    docx(
      root,
      'textBox.docx',
      `<w:p>${run('Str')}<w:r><w:pict><v:shape xmlns:v="urn:schemas-microsoft-com:vml"><v:textbox><w:txbxContent><w:p>${run('zz')}</w:p></w:txbxContent></v:textbox></v:shape></w:pict></w:r>${run('ess')}</w:p>`,
    );
    // Word shows a paragraph whose mark is hidden run into the next one.
    docx(
      root,
      'hiddenMark.docx',
      `<w:p><w:pPr><w:rPr><w:vanish/></w:rPr></w:pPr>${run('Wea')}</w:p><w:p>${run('ther')}</w:p>`,
    );
    expect(found(scanWeatherAndStressDetailed(root))).toEqual([
      'docs/features/hiddenBreak.docx!/word/document.xml:1',
      'docs/features/hiddenMark.docx!/word/document.xml:1',
      'docs/features/moveFrom.docx!/word/document.xml:1',
      'docs/features/textBox.docx!/word/document.xml:1',
    ]);
  });

  it('finds a word whose shown letters are split by ODF hidden text, a hidden, white or 1-point style, or a comment', () => {
    const root = makeTree();
    const spanSplit = '<text:p>Wea<text:span text:style-name="T1">zz</text:span>ther</text:p>';
    odt(
      root,
      'hiddenText.odt',
      '',
      '<text:p>Wea<text:hidden-text text:condition="ooow:1" text:string-value="zz">zz</text:hidden-text>ther</text:p>',
    );
    odt(root, 'displayNone.odt', odfStyle('text:display="none"'), spanSplit);
    odt(root, 'white.odt', odfStyle('fo:color="#ffffff"'), spanSplit);
    odt(root, 'tiny.odt', odfStyle('fo:font-size="1pt"'), spanSplit);
    // A style the part does not define (it may be in styles.xml) may hide too.
    odt(root, 'unknownStyle.odt', '', spanSplit);
    // The shown letters are in a readable span of their own.
    odt(
      root,
      'styledLetters.odt',
      `${odfStyle('fo:color="#ffffff"')}<style:style style:name="T2" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style>`,
      '<text:p><text:span text:style-name="T2">Str</text:span><text:span text:style-name="T1">zz</text:span>ess</text:p>',
    );
    odt(
      root,
      'annotation.odt',
      '',
      '<text:p>Str<office:annotation><text:p>zz</text:p></office:annotation>ess</text:p>',
    );
    // Shown text keeps the letters apart: a span without a style, and spaces
    // around a shown bold span.
    odt(root, 'plain.odt', '', '<text:p>Wea<text:span>zz</text:span>ther</text:p>');
    odt(
      root,
      'spaced.odt',
      odfStyle('fo:font-weight="bold"'),
      '<text:p>Wea <text:span text:style-name="T1">zz</text:span> ther</text:p>',
    );
    expect(found(scanWeatherAndStressDetailed(root))).toEqual([
      'docs/features/annotation.odt!/content.xml:1',
      'docs/features/displayNone.odt!/content.xml:1',
      'docs/features/hiddenText.odt!/content.xml:1',
      'docs/features/styledLetters.odt!/content.xml:1',
      'docs/features/tiny.odt!/content.xml:1',
      'docs/features/unknownStyle.odt!/content.xml:1',
      'docs/features/white.odt!/content.xml:1',
    ]);
  });

  it('finds a PowerPoint word whose shown letters are split by 1-point text', () => {
    const root = makeTree();
    const ns = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';
    const slide = middle =>
      `<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" ${ns}><a:p>` +
      '<a:r><a:rPr lang="en-US"/><a:t>Wea</a:t></a:r>' +
      `<a:r><a:rPr lang="en-US"${middle}/><a:t>zz</a:t></a:r>` +
      '<a:r><a:rPr lang="en-US"/><a:t>ther</a:t></a:r></a:p></p:sld>';
    const pptx = (rel, middle) =>
      writeBytes(
        root,
        `docs/features/${rel}`,
        makeZip([contentTypes, { name: 'ppt/slides/slide1.xml', data: slide(middle) }]),
      );
    pptx('tiny.pptx', ' sz="100"');
    pptx('same.pptx', '');
    expect(found(scanWeatherAndStressDetailed(root))).toEqual(['docs/features/tiny.pptx!/ppt/slides/slide1.xml:1']);
  });
});
