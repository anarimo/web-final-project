"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const client_1 = require("@prisma/client");
const prisma = new client_1.PrismaClient();
async function main() {
    const passwordHash = await bcryptjs_1.default.hash("password123", 10);
    const alice = await prisma.user.upsert({
        where: { email: "alice@example.com" },
        update: {},
        create: {
            email: "alice@example.com",
            username: "alice",
            displayName: "Alice",
            passwordHash,
            bio: "Product designer",
            statusText: "Available"
        }
    });
    const bob = await prisma.user.upsert({
        where: { email: "bob@example.com" },
        update: {},
        create: {
            email: "bob@example.com",
            username: "bob",
            displayName: "Bob",
            passwordHash,
            bio: "Frontend engineer",
            statusText: "Building UI"
        }
    });
    const existing = await prisma.chat.findFirst({
        where: {
            type: client_1.ChatType.PRIVATE,
            AND: [{ members: { some: { userId: alice.id } } }, { members: { some: { userId: bob.id } } }]
        }
    });
    if (!existing) {
        const chat = await prisma.chat.create({
            data: {
                type: client_1.ChatType.PRIVATE,
                members: {
                    create: [
                        { userId: alice.id, role: client_1.MemberRole.OWNER },
                        { userId: bob.id, role: client_1.MemberRole.MEMBER }
                    ]
                }
            }
        });
        await prisma.message.createMany({
            data: [
                { chatId: chat.id, senderId: alice.id, content: "Welcome to the messenger demo!" },
                { chatId: chat.id, senderId: bob.id, content: "Looks great. Real-time works too." }
            ]
        });
    }
}
main()
    .then(async () => prisma.$disconnect())
    .catch(async (error) => {
    // eslint-disable-next-line no-console
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
});
