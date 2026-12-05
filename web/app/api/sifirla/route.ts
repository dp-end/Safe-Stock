/**
 * Demo reset: the escape wallet sends everything it holds back to the cold wallet.
 * Operator only (x-operator-secret header).
 */
import { TOKEN_UNITS, coldAddress, escapeAddress, isOperator, tokenBalance, transferToken } from "@/lib/server";

export async function POST(request: Request) {
  if (!isOperator(request)) return Response.json({ error: "yetkisiz" }, { status: 401 });

  try {
    const escaped = await tokenBalance(escapeAddress());
    if (escaped === 0n) {
      return Response.json({ error: "Geri gönderilecek para yok; kasa zaten dolu." }, { status: 409 });
    }
    const transfer = await transferToken("ESCAPE_PRIVATE_KEY", coldAddress(), escaped);
    return Response.json({
      amount: (escaped / TOKEN_UNITS).toString(),
      transferTx: transfer.transactionHash,
      transferBlock: transfer.blockNumber.toString(),
    });
  } catch (e) {
    return Response.json({ error: (e as Error).message.split("\n")[0] }, { status: 500 });
  }
}
