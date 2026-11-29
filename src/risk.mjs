// The only place that assigns Return risk. docs/CHECKS.md carries the same table; a test compares the two.
export const RISK = {
  'fit-class': 'high', 'size-type': 'high', 'size-system': 'high', 'size-title': 'high', 'size-advice': 'high', 'size-chart': 'high', 'chart-coverage': 'medium', 'chart-system': 'high', 'chart-special': 'medium', 'chart-units': 'low', 'fit-feedback': 'high', 'gender-age': 'high',
  dimensions: 'high', 'product-class': 'high', electrical: 'high',
  colour: 'medium', material: 'medium', pack: 'medium', compat: 'medium',
  care: 'low', warranty: 'low', pattern: 'low', sleeve: 'low', closure: 'low', assembly: 'low'
};
export const ATTR_TITLE = {
  'fit-class': 'Fit', 'size-type': 'Size type', 'size-system': 'Size system', 'size-title': 'Selected size and item title', 'size-advice': 'Size advice', 'size-chart': 'Size chart', 'chart-coverage': 'Size chart sizes', 'chart-system': 'Size chart system', 'chart-special': 'Size chart size type', 'chart-units': 'Size chart units', 'fit-feedback': 'Customer fit feedback', 'gender-age': 'Gender / age group',
  dimensions: 'Dimensions and seating', 'product-class': 'Product class', electrical: 'Electrical specs',
  colour: 'Colour', material: 'Material', pack: 'Pack size', compat: 'Compatibility',
  care: 'Care instructions', warranty: 'Warranty', pattern: 'Pattern', sleeve: 'Sleeve', closure: 'Closure', assembly: 'Assembly'
};
export const RISK_RANK = { high: 0, medium: 1, low: 2 };
export const RISK_LABEL = { high: 'High', medium: 'Medium', low: 'Low' };
