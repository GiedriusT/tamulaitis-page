import { visit } from 'unist-util-visit';
import { extractCustomImageClasses } from './utils';
import type { AstImageNode, AstNode } from './types';

const isImage = (node: AstNode): node is AstImageNode => node.type === 'image';

function processParagraph(node: AstNode) {
  const items = node.children?.filter(child => child.type !== 'break' && !(child.type === 'text' && child.value === '\n'));
  if (!items || items.length < 2 || !items.every(isImage)) return;

  const interactive = extractCustomImageClasses(items[0]).includes('gif-gallery');
  const images = items.map(image => ({
    src: interactive ? image.url.split('#')[0] : image.url,
    alt: image.alt ?? '',
    classes: extractCustomImageClasses(image).join(' '),
  }));

  node.type = 'mdxJsxFlowElement';
  node.name = interactive ? 'ArticleGifGallery' : 'ArticleImageGallery';
  node.attributes = [{ type: 'mdxJsxAttribute', name: 'imagesJson', value: JSON.stringify(images) }];
  node.children = [];
}

const remarkImageGallery = () => function transformer(tree: AstNode) {
  visit(tree, 'paragraph', processParagraph);
};

export default remarkImageGallery;
