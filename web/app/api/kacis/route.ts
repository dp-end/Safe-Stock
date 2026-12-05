/**
 * "Kurucu kaçıyor": the cold wallet sends 200,000 tUSDC to the escape wallet,
 * then the watcher calls poke() so the alarm is written on-chain.
 * Operator only (x-operator-secret header).
 */
import { ESCAPE_AMOUNT, coldAddress, escapeAddress, isOperator, poke, tokenBalance, transferToken } from "@/lib/server";

export async function POST(request: Request) {
  if (!isOperator(request)) return Response.json({ error: "yetkisiz" }, { status: 401 });

  try {
    if ((await tokenBalance(coldAddress())) < ESCAPE_AMOUNT) {
      return Response.json({ error: "Para zaten kaçırılmış. Önce Sıfırla'ya bas." }, { status: 409 });
    }
    const transfer = await transferToken("COLD_PRIVATE_KEY", escapeAddress(), ESCAPE_AMOUNT);
    const alarm = await poke();
    return Response.json({
      transferTx: transfer.transactionHash,
      transferBlock: transfer.blockNumber.toString(),
      alarmTx: alarm.transactionHash,
      alarmBlock: alarm.blockNumber.toString(),
    });
  } catch (e) {
    return Response.json({ error: (e as Error).message.split("\n")[0] }, { status: 500 });
  }
}
