"""HTTP API tests. Everything goes through Django's test client (the public
seam the React app uses); nothing reaches into models or views directly.
The seed command is driven by call_command and checked through the same API."""
from io import StringIO
from unittest.mock import patch

from django.core.management import call_command
from django.test import TestCase


class ApiTestCase(TestCase):
    """Small helpers so each test reads like what the React app would send."""

    def add(self, text):
        return self.client.post('/history', {'text': text}, content_type='application/json')

    def update(self, item_id, fields):
        return self.client.patch(f'/history/{item_id}', fields, content_type='application/json')

    def history(self):
        return self.client.get('/history').json()


class ListHistoryTests(ApiTestCase):
    def test_empty_history_is_an_empty_list(self):
        response = self.client.get('/history')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), [])

    def test_newest_item_comes_first(self):
        self.add('first')
        self.add('second')
        self.assertEqual([i['text'] for i in self.history()], ['second', 'first'])

    def test_only_the_50_most_recent_items_are_returned(self):
        for i in range(51):
            self.add(f'text{i}')
        history = self.history()
        self.assertEqual(len(history), 50)
        self.assertNotIn('text0', [i['text'] for i in history])

    def test_browser_gets_an_html_page_with_text_escaped(self):
        self.add('<b>bold</b>')
        response = self.client.get('/history', headers={'accept': 'text/html'})
        self.assertContains(response, '&lt;b&gt;bold&lt;/b&gt;')


class AddItemTests(ApiTestCase):
    def test_creates_item_with_defaults(self):
        response = self.add('hello')
        self.assertEqual(response.status_code, 201)
        body = response.json()
        self.assertEqual(body['text'], 'hello')
        self.assertEqual(body['note'], '')
        self.assertIs(body['favorite'], False)

    def test_new_item_is_of_type_text(self):
        self.assertEqual(self.add('hello').json()['type'], 'text')

    def test_listed_items_carry_their_type(self):
        self.add('hello')
        self.assertEqual(self.history()[0]['type'], 'text')

    def test_text_is_stripped(self):
        self.assertEqual(self.add('  padded  ').json()['text'], 'padded')

    def test_rejects_blank_text(self):
        response = self.add('   ')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json(), {'error': 'text is required'})

    def test_rejects_non_string_text(self):
        response = self.add(1234)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json(), {'error': 'text must be a string'})

    def test_rejects_text_over_10000_chars(self):
        response = self.add('a' * 10001)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json(), {'error': 'text is too long'})

    def test_accepts_text_of_exactly_10000_chars(self):
        self.assertEqual(self.add('a' * 10000).status_code, 201)

    def test_malformed_json_is_a_json_400(self):
        response = self.client.post('/history', 'not json', content_type='application/json')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json(), {'error': 'bad request'})

    def test_recopying_old_text_bumps_it_instead_of_duplicating(self):
        first = self.add('A').json()
        self.add('B')

        response = self.add('A')

        self.assertEqual(response.status_code, 200)  # not 201: no new row
        self.assertEqual(response.json()['id'], first['id'])
        self.assertEqual([i['text'] for i in self.history()], ['A', 'B'])


class UpdateItemTests(ApiTestCase):
    def test_updating_note_keeps_favorite(self):
        item = self.add('hello').json()
        self.update(item['id'], {'favorite': True})

        response = self.update(item['id'], {'note': 'a note'})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['note'], 'a note')
        self.assertIs(response.json()['favorite'], True)

    def test_updating_favorite_keeps_note(self):
        item = self.add('hello').json()
        self.update(item['id'], {'note': 'existing note'})

        response = self.update(item['id'], {'favorite': True})

        self.assertIs(response.json()['favorite'], True)
        self.assertEqual(response.json()['note'], 'existing note')

    def test_empty_body_changes_nothing(self):
        item = self.add('hello').json()
        response = self.update(item['id'], {})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), item)

    def test_malformed_json_is_a_json_400(self):
        item = self.add('hello').json()
        response = self.update(item['id'], 'not json')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json(), {'error': 'bad request'})

    def test_missing_item_is_a_json_404(self):
        response = self.update(9999, {'favorite': True})
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json(), {'error': 'not found'})


class DeleteItemTests(ApiTestCase):
    def test_deletes_the_item(self):
        item = self.add('hello').json()

        response = self.client.delete(f'/history/{item["id"]}')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {'deleted': item['id']})
        self.assertEqual(self.history(), [])

    def test_missing_item_is_a_json_404(self):
        response = self.client.delete('/history/9999')
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json(), {'error': 'not found'})


class SeedCommandTests(ApiTestCase):
    def seed(self, *args):
        call_command('seed', *args, stdout=StringIO())

    def test_seeding_twice_does_not_duplicate(self):
        self.seed()
        self.seed()
        self.assertEqual(len(self.history()), 8)

    def test_clear_removes_existing_items_first(self):
        self.add('mine')
        self.seed('--clear')
        self.assertNotIn('mine', [i['text'] for i in self.history()])


class ErrorPageTests(ApiTestCase):
    def test_unknown_url_is_a_json_404(self):
        response = self.client.get('/nope')
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json(), {'error': 'not found'})

    def test_crash_is_a_json_500(self):
        self.client.raise_request_exception = False
        broken = patch('clipboard.views.ClipboardItem.objects.order_by', side_effect=RuntimeError)
        with broken, self.assertLogs('django.request', 'ERROR'):
            response = self.client.get('/history')
        self.assertEqual(response.status_code, 500)
        self.assertEqual(response.json(), {'error': 'internal server error'})
