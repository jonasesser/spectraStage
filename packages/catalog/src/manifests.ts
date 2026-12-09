import { createCatalog } from '@spectrastage/shared';
import { halloweenManifest } from '@spectrastage/theme-halloween/manifest';
import { basicManifest } from '@spectrastage/theme-basic/manifest';
import { winterManifest } from '@spectrastage/theme-winter/manifest';

/**
 * All installed themes (build-time registration). The first theme is the default. Locked (private)
 * themes stay hidden until a show is unlocked with the server's code.
 */
export const catalog = createCatalog([halloweenManifest, basicManifest, winterManifest]);
