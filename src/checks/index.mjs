// The ordered list of checks. The index is the tie-break in the display order.
import { CHECK_FIT, CHECK_SIZE_TYPE } from './fit.mjs';
import { CHECK_SIZE_SYSTEM, CHECK_SIZE_ADVICE, CHECK_SIZE_CHART } from './size.mjs';
import { CHECK_SIZE_TITLE } from './size-title.mjs';
import { CHECK_CHART_COVERAGE, CHECK_CHART_SYSTEM, CHECK_CHART_SPECIAL, CHECK_CHART_UNITS } from './chart.mjs';
import { CHECK_FIT_FEEDBACK } from './customer-fit.mjs';
import { CHECK_GENDER } from './gender-age.mjs';
import { CHECK_DIMENSIONS } from './dimensions.mjs';
import { CHECK_PRODUCT_CLASS } from './product-class.mjs';
import { CHECK_COLOUR } from './colour.mjs';
import { CHECK_MATERIAL } from './material.mjs';
import { CHECK_PACK } from './pack.mjs';
import { CHECK_SLEEVE, CHECK_CLOSURE, CHECK_PATTERN } from './apparel-attrs.mjs';
import { CHECK_ASSEMBLY, CHECK_CARE, CHECK_COMPAT, CHECK_ELECTRICAL, CHECK_WARRANTY } from './others.mjs';

export const CHECKS = [
  CHECK_FIT, CHECK_SIZE_TYPE, CHECK_SIZE_SYSTEM, CHECK_SIZE_TITLE, CHECK_SIZE_ADVICE, CHECK_SIZE_CHART,
  CHECK_CHART_COVERAGE, CHECK_CHART_SYSTEM, CHECK_CHART_SPECIAL, CHECK_CHART_UNITS, CHECK_FIT_FEEDBACK, CHECK_GENDER,
  CHECK_DIMENSIONS, CHECK_PRODUCT_CLASS, CHECK_ELECTRICAL,
  CHECK_COLOUR, CHECK_MATERIAL, CHECK_PACK, CHECK_COMPAT,
  CHECK_CARE, CHECK_WARRANTY, CHECK_PATTERN, CHECK_SLEEVE, CHECK_CLOSURE, CHECK_ASSEMBLY
];
