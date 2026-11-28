"""HTTP API tests. Everything goes through Django's test client (the public
seam the React app uses); nothing reaches into models or views directly."""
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


class AddItemTests(ApiTestCase):
    def test_creates_item_with_defaults(self):
        response = self.add('hello')
        self.assertEqual(response.status_code, 201)
        body = response.json()
        self.assertEqual(body['text'], 'hello')
        self.assertEqual(body['note'], '')
        self.assertIs(body['favorite'], False)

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
