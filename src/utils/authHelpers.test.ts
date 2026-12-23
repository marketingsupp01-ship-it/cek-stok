import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatAuthErrorMessage,
  isInAppBrowser,
  isIosDevice,
  isPopupRelatedError,
} from './authHelpers';

test('isIosDevice detects iPhone, iPad, iPod, and iPadOS desktop-mode user agents', () => {
  assert.equal(
    isIosDevice(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15',
      5
    ),
    true
  );
  assert.equal(
    isIosDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5),
    true
  );
  assert.equal(
    isIosDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0),
    false
  );
  assert.equal(
    isIosDevice('Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/128.0.0.0', 5),
    false
  );
});

test('isInAppBrowser identifies WhatsApp, Instagram, Line, and Facebook WebViews', () => {
  assert.equal(isInAppBrowser('Mozilla/5.0 Instagram 345.0.0 iPhone'), true);
  assert.equal(isInAppBrowser('Mozilla/5.0 WhatsApp/2.24 iPhone'), true);
  assert.equal(isInAppBrowser('Mozilla/5.0 Line/14.0.0 iPhone'), true);
  assert.equal(
    isInAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Version/18.1 Mobile/15E148 Safari/604.1'),
    false
  );
});

test('formatAuthErrorMessage returns specific Indonesian guidance and real error code instead of generic popup message', () => {
  const blocked = formatAuthErrorMessage({ code: 'auth/popup-blocked' });
  assert.ok(blocked.includes('Masuk Tanpa Pop-up'));

  const unauthorized = formatAuthErrorMessage({ code: 'auth/unauthorized-domain' });
  assert.ok(unauthorized.includes('Domain ini belum diizinkan'));

  const network = formatAuthErrorMessage({ code: 'auth/network-request-failed' });
  assert.ok(network.includes('Koneksi internet'));

  const unknown = formatAuthErrorMessage({ code: 'auth/some-ios-code' });
  assert.ok(unknown.includes('auth/some-ios-code'));
  assert.equal(unknown.includes('Pastikan pop-up diizinkan'), false);

  assert.equal(isPopupRelatedError({ code: 'auth/popup-blocked' }), true);
  assert.equal(isPopupRelatedError({ code: 'auth/internal-error' }), true);
  assert.equal(isPopupRelatedError({ code: 'auth/unauthorized-domain' }), false);
});
