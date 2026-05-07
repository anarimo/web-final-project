from tests.conftest import auth_headers


def register(client, username: str, email: str):
    return client.post(
        "/api/v1/auth/register",
        json={
            "username": username,
            "email": email,
            "password": "password123",
            "display_name": username.capitalize(),
        },
    )


def login(client, email_or_username: str):
    return client.post(
        "/api/v1/auth/login",
        json={"email_or_username": email_or_username, "password": "password123"},
    )


def test_register_and_login(client):
    r = register(client, "alice", "alice@example.com")
    assert r.status_code == 200
    token = r.json()["access_token"]
    me = client.get("/api/v1/users/me", headers=auth_headers(token))
    assert me.status_code == 200
    assert me.json()["username"] == "alice"
    lg = login(client, "alice")
    assert lg.status_code == 200


def test_create_chat_and_send_get_messages(client):
    a = register(client, "alice", "alice@example.com").json()["access_token"]
    register(client, "bob", "bob@example.com")
    b = login(client, "bob").json()["access_token"]
    bob_me = client.get("/api/v1/users/me", headers=auth_headers(b)).json()

    chat = client.post("/api/v1/chats/private", json={"user_id": bob_me["id"]}, headers=auth_headers(a))
    assert chat.status_code == 200, chat.text
    chat_id = chat.json()["id"]

    sent = client.post(
        f"/api/v1/chats/{chat_id}/messages",
        json={"content": "hello"},
        headers=auth_headers(a),
    )
    assert sent.status_code == 200
    messages = client.get(f"/api/v1/chats/{chat_id}/messages", headers=auth_headers(b))
    assert messages.status_code == 200
    assert len(messages.json()) == 1


def test_permissions_for_edit_delete(client):
    a = register(client, "alice", "alice@example.com").json()["access_token"]
    register(client, "bob", "bob@example.com")
    b = login(client, "bob").json()["access_token"]
    bob_me = client.get("/api/v1/users/me", headers=auth_headers(b)).json()
    chat_resp = client.post("/api/v1/chats/private", json={"user_id": bob_me["id"]}, headers=auth_headers(a))
    assert chat_resp.status_code == 200, chat_resp.text
    chat_id = chat_resp.json()["id"]
    message_id = client.post(
        f"/api/v1/chats/{chat_id}/messages", json={"content": "hello"}, headers=auth_headers(a)
    ).json()["id"]
    forbidden = client.patch(f"/api/v1/messages/{message_id}", json={"content": "hack"}, headers=auth_headers(b))
    assert forbidden.status_code == 403


def test_notifications_flow(client):
    a = register(client, "alice", "alice@example.com").json()["access_token"]
    register(client, "bob", "bob@example.com")
    b = login(client, "bob").json()["access_token"]
    bob_id = client.get("/api/v1/users/me", headers=auth_headers(b)).json()["id"]
    group_resp = client.post("/api/v1/chats/group", json={"title": "grp", "member_ids": []}, headers=auth_headers(a))
    assert group_resp.status_code == 200, group_resp.text
    chat_id = group_resp.json()["id"]
    add = client.post(f"/api/v1/chats/{chat_id}/members", json={"user_id": bob_id}, headers=auth_headers(a))
    assert add.status_code == 200
    list_n = client.get("/api/v1/notifications", headers=auth_headers(b))
    assert list_n.status_code == 200
    assert len(list_n.json()) >= 1
