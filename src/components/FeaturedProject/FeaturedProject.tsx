import React, { useRef } from 'react';
import S from './FeaturedProject.module.scss';
import { SHIL_QUEST_STORE_URL, SHIL_STEAM_URL } from '../../constants';
import { getTranslations } from '../../i18n/utils';
import { LEFT_DECORATIONS, RIGHT_DECORATIONS, type Decoration } from './decorations';
import { MetaLogo, SteamLogo } from './StoreLogos';
import useBannerMotion from './useBannerMotion';

const renderDecorations = (decorations: Decoration[], sideClassName: string) => (
  <div className={`${S.decorations} ${sideClassName}`} data-decorations aria-hidden="true">
    {decorations.map(({
      x, y, width, height, depth, shape,
    }) => (
      <div
        key={shape}
        className={S.decoration}
        data-depth={depth}
        style={{
          left: `${x}%`, top: `${y}%`, width, height, clipPath: shape,
        }}
      />
    ))}
  </div>
);

function FeaturedProject() {
  const t = getTranslations();
  const bannerRef = useRef<HTMLDivElement>(null);
  const logoRef = useRef<HTMLImageElement>(null);
  useBannerMotion(bannerRef, logoRef);

  return (
    <section>
      <h2>{t('featuredProject.title')}</h2>
      <div ref={bannerRef} className={S.featuredProjectBanner}>
        {renderDecorations(LEFT_DECORATIONS, S.decorationsLeft)}
        {renderDecorations(RIGHT_DECORATIONS, S.decorationsRight)}
        <div className={S.featuredProjectLogoContainer}>
          <img ref={logoRef} className={S.featuredProjectLogo} src="/featured/shil-logo.svg" width={1161} height={406} alt="Shil" />
        </div>
        <p className={S.featuredProjectTagline}>{t('featuredProject.tagline')}</p>
        <div className={S.storeButtons}>
          <a className={S.storeButton} href={SHIL_STEAM_URL} target="_blank" rel="noopener noreferrer">
            {t('featuredProject.wishlistOn')}
            {' '}
            <SteamLogo className={S.storeLogo} />
            <strong>Steam</strong>
          </a>
          <a className={S.storeButton} href={SHIL_QUEST_STORE_URL} target="_blank" rel="noopener noreferrer">
            {t('featuredProject.buyOn')}
            {' '}
            <MetaLogo className={S.storeLogo} />
            <strong>Quest Store</strong>
          </a>
        </div>
      </div>
    </section>
  );
}

export default FeaturedProject;
