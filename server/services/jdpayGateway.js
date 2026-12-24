const crypto = require('crypto');

const JDPAY_BASE_URL = (process.env.JDPAY_BASE_URL || 'https://pay4-jdpay4.jd.management').replace(/\/+$/, '');
const JDPAY_MERCHANT = process.env.JDPAY_MERCHANT || 'vaultx';
const JDPAY_KEY = process.env.JDPAY_KEY || '06568b0bfa884077c39f024ba9ca513cf13a71903d108497e52817f44b3a4f3e';
const JDPAY_PAYMENT_TYPE = String(process.env.JDPAY_PAYMENT_TYPE || '1');

function signPayload(payload, merchantKey = JDPAY_KEY) {
  const keys = Object.keys(payload)
    .filter((k) => k !== 'sign' && payload[k] !== undefined && payload[k] !== null)
    .sort();
  const base = keys.map((k) => `${k}=${payload[k]}`).join('&') + `&key=${merchantKey}`;
  return crypto.createHash('md5').update(base).digest('hex').toLowerCase();
}

async function postJson(endpoint, payload) {
  if (!JDPAY_MERCHANT || !JDPAY_KEY) {
    throw new Error('JDPAY_MERCHANT and JDPAY_KEY environment variables are required.');
  }
  const body = { ...payload, merchant: JDPAY_MERCHANT };
  body.sign = signPayload(body);

  const res = await fetch(`${JDPAY_BASE_URL}${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `JDPay HTTP ${res.status}`);
  }
  return data;
}

function extractPayUrl(response = {}) {
  for (const field of ['redirect_url', 'qrcode_url', 'gcash_qr_url']) {
    const val = String(response[field] || '').trim();
    if (val) return val;
  }
  return '';
}

class JdpayGateway {
  async createDeposit({ amount, order_id, bank_code = 'gcash', callback_url, return_url }) {
    const resp = await postJson('/api/transfer', {
      payment_type: JDPAY_PAYMENT_TYPE,
      amount: Number(amount),
      order_id,
      bank_code,
      callback_url,
      return_url: return_url || callback_url,
    });
    return {
      ...resp,
      pay_url: extractPayUrl(resp),
    };
  }

  async createPayment(payload = {}) {
    const amountPhp = Number((Number(payload.amount || 0) / 100).toFixed(2));
    let returnUrl = payload.return_url || '';
    if (!returnUrl && payload.notify_url) {
      try {
        const u = new URL(payload.notify_url);
        returnUrl = `${u.origin}/user#packages`;
      } catch {
        returnUrl = 'https://vaultxph.vip/user#packages';
      }
    }
    const resp = await this.createDeposit({
      amount: amountPhp,
      order_id: payload.out_trade_no,
      bank_code: payload.bank_code || 'gcash',
      callback_url: payload.notify_url,
      return_url: returnUrl || 'https://vaultxph.vip/user#packages',
    });
    return {
      code: String(resp.status) === '1' ? 0 : 1,
      message: resp.message,
      data: {
        pay_url: resp.pay_url,
        trade_no: resp.order_id || payload.out_trade_no,
      },
    };
  }

  verifyCallback(payload) {
    return Boolean(payload && (payload.out_trade_no || payload.order_id));
  }

  async queryOrder({ order_id }) {
    return postJson('/api/query', { order_id });
  }

  async createWithdrawal({ total_amount, order_id, bank = 'gcash', bank_card_name, bank_card_account, bank_card_remark = 'no', callback_url }) {
    const payload = {
      total_amount: String(total_amount),
      order_id,
      bank,
      bank_card_name: String(bank_card_name || ''),
      bank_card_account: String(bank_card_account || ''),
      bank_card_remark: String(bank_card_remark || 'no'),
    };
    if (callback_url) payload.callback_url = callback_url;
    return postJson('/api/daifu', payload);
  }

  async createPayout(payload = {}) {
    const rawBank = String(payload.bank_code || payload.bank || payload.bank_params?.bank_code || 'gcash').toLowerCase();
    const bank = rawBank.includes('maya') || rawBank === 'pmp'
      ? 'PMP'
      : rawBank.includes('gotyme') || rawBank === 'got'
        ? 'GOT'
        : 'gcash';
    const amountPhp = payload.total_amount !== undefined
      ? String(payload.total_amount)
      : String(Number((Number(payload.amount || 0) / 100).toFixed(2)));
    const resp = await this.createWithdrawal({
      total_amount: amountPhp,
      order_id: payload.out_trade_no || payload.order_id,
      bank,
      bank_card_name: payload.account_name || payload.bank_card_name || payload.bank_params?.account_name || '',
      bank_card_account: payload.account_number || payload.bank_card_account || payload.bank_params?.account_number || '',
      bank_card_remark: payload.bank_card_remark || 'no',
      callback_url: payload.notify_url || payload.callback_url,
    });
    const st = String(resp?.status ?? '').trim().toLowerCase();
    const isAccepted =
      ['1', '2', '4', '5', 'success', 'ok', 'true'].includes(st) ||
      (st === '' && Number(resp?.code) === 0);
    return {
      code: isAccepted ? 0 : 1,
      status: resp?.status,
      message: resp?.message || (isAccepted ? 'success' : 'JDPay payout rejected'),
      data: {
        trade_no: resp?.order_id || payload.out_trade_no || payload.order_id,
        transfer_no: resp?.order_id || payload.out_trade_no || payload.order_id,
      },
    };
  }

  async getBalance() {
    return postJson('/api/me', {});
  }

  async queryWallets() {
    const resp = await this.getBalance();
    const availPhp = Number(resp?.balance || 0);
    const pendingPhp = Number(resp?.pending_balance || 0);
    return {
      code: 0,
      message: 'success',
      data: {
        balance: Math.round(availPhp * 100),
        frozen_balance: Math.round(pendingPhp * 100),
        balance_php: availPhp,
      },
    };
  }

  async queryTransfer(payload = {}) {
    return this.queryOrder({ order_id: payload.out_trade_no || payload.order_id });
  }
}

module.exports = {
  JdpayGateway,
  signPayload,
  extractPayUrl,
};
