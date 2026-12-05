/**
 * Demo reset: the escape wallet sends the 200,000 tUSDC back to the cold wallet.
 * Operator only (x-operator-secret header).
 */
import { ESCAPE_AMOUNT, coldAddress, escapeAddress, isOperator, tokenBalance, transferToken } from "@/lib/server";

export async function POST(request: Request) {
  if (!isOperator(request)) return Response.json({ error: "yetkisiz" }, { status: 401 });

  try {
    if ((await tokenBalance(escapeAddress())) < ESCAPE_AMOUNT) {
      return Response.json({ error: "Geri gönderilecek para yok; kasa zaten dolu." }, { status: 409 });
    }
    const transfer = await transferToken("ESCAPE_PRIVATE_KEY", coldAddress(), ESCAPE_AMOUNT);
    return Response.json({ transferTx: transfer.transactionHash, transferBlock: transfer.blockNumber.toString() });
  } catch (e) {
    return Response.json({ error: (e as Error).message.split("\n")[0] }, { status: 500 });
  }
}
