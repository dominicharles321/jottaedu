import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderInlineText, stripMarkdownForSpeech } from './inlineText';

function collectElements(node: React.ReactNode): Array<{ type: string; text: string }> {
  if (node == null || typeof node === 'boolean') return [];
  if (typeof node === 'string' || typeof node === 'number') {
    return [{ type: '#text', text: String(node) }];
  }
  if (Array.isArray(node)) {
    return node.flatMap(collectElements);
  }
  if (React.isValidElement(node)) {
    const props = node.props as { children?: React.ReactNode; latex?: string };
    const typeName = typeof node.type === 'string' ? node.type : node.type.name || 'component';
    if (node.type === React.Fragment) {
      return collectElements(props.children);
    }
    const inner = collectElements(props.children)
      .map((c) => c.text)
      .join('');
    return [{ type: typeName, text: props.latex ?? inner }];
  }
  return [];
}

describe('renderInlineText', () => {
  it('renders *Zea mays* and escaped \\*Zea mays\\* as italic without stray asterisks', () => {
    const nodes = renderInlineText('*Zea mays*');
    const elements = collectElements(nodes).filter((el) => el.text !== '');
    assert.deepEqual(elements, [{ type: 'em', text: 'Zea mays' }]);

    const escaped = collectElements(renderInlineText('\\*Zea mays\\*')).filter((el) => el.text !== '');
    assert.deepEqual(escaped, [{ type: 'em', text: 'Zea mays' }]);
  });

  it('renders ***bold italic*** and nested *italic* inside **bold** cleanly', () => {
    const boldItalic = collectElements(renderInlineText('***Crucial rule***')).filter((el) => el.text !== '');
    assert.deepEqual(boldItalic, [{ type: 'strong', text: 'Crucial rule' }]);

    const nested = collectElements(renderInlineText('**Use *Zea mays* properly**')).filter((el) => el.text !== '');
    assert.equal(nested[0]?.type, 'strong');
    assert.equal(nested[0]?.text, 'Use Zea mays properly');
  });

  it('does not eat multiplication asterisks surrounded by spaces', () => {
    const math = collectElements(renderInlineText('Calculate 2 * 3 and 4 * 5.')).filter((el) => el.text !== '');
    assert.equal(math.some((el) => el.type === 'em'), false);
    assert.equal(math.map((el) => el.text).join(''), 'Calculate 2 * 3 and 4 * 5.');
  });

  it('keeps dollar amounts plain while rendering LaTeX math', () => {
    const elements = collectElements(renderInlineText('Cost is $500 while $x^2$ is quadratic.')).filter(
      (el) => el.text !== ''
    );
    assert.equal(elements.some((el) => el.type === '#text' && el.text.includes('$500')), true);
    assert.equal(elements.some((el) => el.type === 'MathExpression' && el.text === 'x^2'), true);
  });

  it('strips markdown asterisks cleanly for TTS speech', () => {
    assert.equal(stripMarkdownForSpeech('***Bold*** and *Zea mays* with $x^2$'), 'Bold and Zea mays with x squared');
  });
});
