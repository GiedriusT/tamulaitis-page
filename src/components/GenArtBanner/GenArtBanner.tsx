import React, { useEffect, useRef } from 'react';
import S from './GenArtBanner.module.scss';
import { GEN_ART_URL } from '../../constants';
import { getTranslations } from '../../i18n/utils';
import startRiverSketch, { BANNER_RIVER } from '../../utils/riverSketch';

function GenArtBanner() {
  const t = getTranslations();
  const bannerRef = useRef<HTMLAnchorElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (!bannerRef.current || !canvasRef.current || !textRef.current) return undefined;
    return startRiverSketch(bannerRef.current, canvasRef.current, textRef.current, BANNER_RIVER);
  }, []);

  return (
    <a ref={bannerRef} className={S.genArtBanner} href={GEN_ART_URL} target="_blank" rel="noopener">
      <canvas ref={canvasRef} className={S.genArtCanvas} aria-hidden="true" />
      <p ref={textRef} className={S.genArtText}>
        <span className={S.genArtTitle}>{t('genArtBanner.title')}</span>
        {' '}
        <span className={S.genArtLink}>{GEN_ART_URL.replace('https://', '')}</span>
      </p>
    </a>
  );
}

export default GenArtBanner;
