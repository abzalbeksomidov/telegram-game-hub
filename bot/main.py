"""
Telegram Game Hub Bot (20 Games) — Python aiogram 3
Never hardcode BOT_TOKEN! Provide it via environment variables.
Includes aiohttp /health endpoint for Render / UptimeRobot uptime checks.
"""
import asyncio
import logging
import os
import secrets
from aiohttp import web
from aiogram import Bot, Dispatcher, F
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.filters import Command, CommandObject
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup, Message, WebAppInfo
from dotenv import load_dotenv

load_dotenv()

BOT_TOKEN = os.environ.get("BOT_TOKEN", "").strip()
MINI_APP_URL = os.environ.get("MINI_APP_URL", "https://example.com").rstrip("/")
BOT_USERNAME = os.environ.get("BOT_USERNAME", "your_gamehub_bot").lstrip("@")
PORT = int(os.environ.get("PORT", "8080"))

GAMES_LIST = [
    "1. ♟ Shaxmat", "2. ⛀ Shashka", "3. ⚫ Reversi", "4. ⭕ Gomoku",
    "5. 🔴 Toʻrtta qator", "6. 🎲 Nardi", "7. 🁣 Domino", "8. 🃏 Durak",
    "9. 🂡 21 (Ochko)", "10. ⚽ Penalti", "11. 🏒 Air Hockey", "12. 🏓 Stol tennisi",
    "13. 🎱 Bilyard", "14. ⛳ Mini Golf", "15. 🎳 Bouling", "16. 🏀 Basketbol",
    "17. 🎯 Dart", "18. 🚢 Dengiz jangi", "19. ⬚ Nuqta va kvadratlar", "20. ❌ XO",
]

logging.basicConfig(level=logging.INFO)
dp = Dispatcher()


def build_app_url(room_id: str | None = None, game_id: str | None = None) -> str:
    params = []
    if room_id:
        params.append(f"room={room_id}")
    if game_id:
        params.append(f"game={game_id}")
    if not params:
        return MINI_APP_URL
    return f"{MINI_APP_URL}?{'&'.join(params)}"


def main_keyboard(room_id: str | None = None) -> InlineKeyboardMarkup:
    url = build_app_url(room_id=room_id)
    buttons = [
        [InlineKeyboardButton(text="🎮 Oʻyinlar markazini ochish (20 ta)", web_app=WebAppInfo(url=url))],
        [
            InlineKeyboardButton(text="♟ Shaxmat", web_app=WebAppInfo(url=build_app_url(game_id="chess"))),
            InlineKeyboardButton(text="⛀ Shashka", web_app=WebAppInfo(url=build_app_url(game_id="checkers"))),
        ],
        [
            InlineKeyboardButton(text="🃏 Durak", web_app=WebAppInfo(url=build_app_url(game_id="durak"))),
            InlineKeyboardButton(text="⚽ Penalti", web_app=WebAppInfo(url=build_app_url(game_id="penalty"))),
        ],
        [InlineKeyboardButton(text="🔗 Doʻstni taklif qilish", callback_data="create_invite")],
    ]
    return InlineKeyboardMarkup(inline_keyboard=buttons)


@dp.message(Command("start"))
async def cmd_start(message: Message, command: CommandObject) -> None:
    room_arg = (command.args or "").strip()
    if room_arg:
        safe_room = "".join(ch for ch in room_arg if ch.isalnum() or ch in "_-")[:24]
        await message.answer(
            f"⚔️ <b>Taklifnoma qabul qilindi!</b>\n"
            f"Xona kodi: <code>{safe_room}</code>\n\n"
            f"Doʻstingiz bilan oʻyinni boshlash uchun quyidagi tugmani bosing:",
            reply_markup=main_keyboard(room_id=safe_room),
        )
        return

    await message.answer(
        "🎮 <b>GameHub — 20 ta onlayn va bot oʻyinlar!</b>\n\n"
        "Doʻstlaringiz bilan xona ochib yoki AI botga qarshi (Oson / Oʻrta / Qiyin) oʻynang.\n"
        "Buyruqlar: /games — barcha oʻyinlar, /invite — doʻstga havola yaratish.",
        reply_markup=main_keyboard(),
    )


@dp.message(Command("games"))
async def cmd_games(message: Message) -> None:
    text = "<b>📋 Barcha 20 ta oʻyin:</b>\n\n" + "\n".join(GAMES_LIST)
    await message.answer(text, reply_markup=main_keyboard())


@dp.message(Command("invite"))
async def cmd_invite(message: Message) -> None:
    room_code = secrets.token_hex(3).upper()
    invite_link = f"https://t.me/{BOT_USERNAME}?startapp={room_code}"
    await message.answer(
        f"🔗 <b>Shaxsiy oʻyin xonasi tayyor!</b>\n"
        f"Kod: <code>{room_code}</code>\n"
        f"Havola: {invite_link}\n\n"
        f"Shu havolani doʻstingizga yuboring yoki oʻzingiz xonaga kiring:",
        reply_markup=InlineKeyboardMarkup(
            inline_keyboard=[
                [InlineKeyboardButton(text="🚀 Xonaga kirish", web_app=WebAppInfo(url=build_app_url(room_id=room_code)))],
            ]
        ),
    )


@dp.callback_query(F.data == "create_invite")
async def cb_invite(callback) -> None:
    room_code = secrets.token_hex(3).upper()
    invite_link = f"https://t.me/{BOT_USERNAME}?startapp={room_code}"
    await callback.message.answer(
        f"📨 <b>Doʻstingizga yuboring:</b>\n{invite_link}\nXona: <code>{room_code}</code>",
        reply_markup=InlineKeyboardMarkup(
            inline_keyboard=[
                [InlineKeyboardButton(text="🎮 Xonani ochish", web_app=WebAppInfo(url=build_app_url(room_id=room_code)))],
            ]
        ),
    )
    await callback.answer()


async def start_health_server() -> web.AppRunner:
    app = web.Application()

    async def health(_req: web.Request) -> web.Response:
        return web.json_response({"status": "ok", "service": "gamehub-bot", "games": len(GAMES_LIST)})

    app.router.add_get("/", health)
    app.router.add_get("/health", health)
    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, "0.0.0.0", PORT)
    await site.start()
    logging.info("Health server started on port %s", PORT)
    return runner


async def main() -> None:
    if not BOT_TOKEN:
        raise RuntimeError("BOT_TOKEN environment variable is missing! Never hardcode your token.")
    runner = await start_health_server()
    bot = Bot(token=BOT_TOKEN, default=DefaultBotProperties(parse_mode=ParseMode.HTML))
    try:
        await bot.delete_webhook(drop_pending_updates=True)
        await dp.start_polling(bot)
    finally:
        await runner.cleanup()
        await bot.session.close()


if __name__ == "__main__":
    asyncio.run(main())
