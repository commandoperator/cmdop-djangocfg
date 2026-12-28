import { installTranslationResilience } from 'translation-resilience';

// Readers let their browser translate these pages; without this the next press may leave an empty one. An app of a project takes the same from
// `@djangocfg/nextjs/translated-page`; this site builds without our packages.
installTranslationResilience();
