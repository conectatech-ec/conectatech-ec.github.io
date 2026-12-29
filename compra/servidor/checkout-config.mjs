// Preparation only. The existing Worker's deployer must carry this file unchanged
// until the commercial host and release have been verified and authorized.
export const CHECKOUT_CONFIG = Object.freeze({
  enabled: false,
  commercialOrigin: null,
  storefrontOrigin: 'https://conectatech-ec.github.io',
  objectName: 'messenger-development',
  deliveries: [],
  payment: 'cod',
  nationalShippingEnabled: false,
  maxRequestsPerDay: 1000,
  maxRequestsPerClientHour: 30,
  maxOrdersPerDay: 30,
  maxOpenOrders: 300,
  quoteTtlMs: 900000,
  customerRetentionDays: 30
});

// Assemble only from the reviewed subset, never from the entire XML.
// Deliberately does not enable routes, assign a host or modify the live config.
export function prepareQuitoDeliveries(plan, verifiedSkus) {
  const scope = plan?.launchScope, offer = plan?.approvedLocalOffer;
  if (!offer || offer.schedule !== 'quito_same_day' || offer.costCents !== 500 ||
      offer.sourceHash !== scope?.sourceHash || !Array.isArray(scope.allowedSkus) ||
      !Array.isArray(verifiedSkus) || !verifiedSkus.length ||
      new Set(verifiedSkus).size !== verifiedSkus.length ||
      verifiedSkus.some(k => !scope.allowedSkus.includes(k))) throw Error('ALCANCE_SIN_VALIDAR');
  return plan.sectorOptions.map(zone => ({...offer, id:zone.id, label:zone.label,
    postalCodes:[...zone.postalCodes], allowedSkus:[...verifiedSkus]}));
}
