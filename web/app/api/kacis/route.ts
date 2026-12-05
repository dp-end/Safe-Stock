/**
 * "Kurucu kaçıyor": the cold wallet sends the amount typed by the operator to
 * the escape wallet. If the vault no longer covers the liabilities, the
 * watcher calls poke() so the alarm is written on-chain.
 * Body: { "amount": "30000" } (whole tUSDC). Operator only (x-operator-secret header).
 */
import {
  TOKEN_UNITS,
  coldAddress,
  escapeAddress,
  isOperator,
  parseWholeTokens,
  poke,
  readStatus,
  tokenBalance,
  transferToken,
} from "@/lib/server";

export async function POST(request: Request) {
  if (!isOperator(request)) return Response.json({ error: "yetkisiz" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const amount = parseWholeTokens(body.amount);
  if (amount === null) return Response.json({ error: "Geçerli bir miktar yaz (tam sayı, tUSDC)." }, { status: 400 });

  try {
    const coldBalance = await tokenBalance(coldAddress());
    if (amount > coldBalance) {
      return Response.json(
        { error: `Soğuk cüzdanda ${(coldBalance / TOKEN_UNITS).toLocaleString("tr-TR")} tUSDC var; en fazla bu kadar kaçırılabilir.` },
        { status: 409 },
      );
    }

    const transfer = await transferToken("COLD_PRIVATE_KEY", escapeAddress(), amount);
    const { code, ratioBps } = await readStatus();
    // Only spend gas on an on-chain alarm when the status is no longer healthy
    const alarm = code !== 0 ? await poke() : null;

    return Response.json({
      amount: (amount / TOKEN_UNITS).toString(),
      transferTx: transfer.transactionHash,
      transferBlock: transfer.blockNumber.toString(),
      status: code,
      ratioBps: ratioBps.toString(),
      alarmTx: alarm?.transactionHash ?? null,
    });
  } catch (e) {
    return Response.json({ error: (e as Error).message.split("\n")[0] }, { status: 500 });
  }
}
