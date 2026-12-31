export function canOpenBilling() {
  // Desktop also sets isNative. Only the mobile apps must hide these actions.
  return (
    !BUILD_CONFIG.isAndroid &&
    !BUILD_CONFIG.isIOS &&
    (BUILD_CONFIG.isWeb || BUILD_CONFIG.isMobileWeb || BUILD_CONFIG.isElectron)
  );
}

export function checkedBillingUrl(action: 'checkout' | 'portal', raw?: string) {
  const origin =
    action === 'checkout'
      ? 'https://checkout.stripe.com'
      : 'https://billing.stripe.com';
  const url = raw && URL.canParse(raw) ? new URL(raw) : null;
  if (!url || url.origin !== origin || url.username || url.password) {
    throw new Error('Could not verify the billing link. Please try again.');
  }
  return url.href;
}
