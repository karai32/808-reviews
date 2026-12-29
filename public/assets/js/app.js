$(function () {
	'use strict';

	$(document).on('click', '[data-submenu-toggle]', function () {
		var open = !$(this).hasClass('open');
		$(this).toggleClass('open', open).attr('aria-expanded', open);
		$(this).next('ul').prop('hidden', !open);
	});

	$(document).on('click', '[data-mobile-open]', function () {
		$('.app').addClass('menu-open');
	});
	$(document).on('click', '[data-mobile-close]', function () {
		$('.app').removeClass('menu-open');
	});

	$(document).on('click', '.toggle-password', function () {
		var $input = $(this).siblings('.pass-input');
		var show = $input.attr('type') === 'password';
		$input.attr('type', show ? 'text' : 'password');
		$(this).toggleClass('feather-eye-off', !show).toggleClass('feather-eye', show);
	});

	$('[data-login-form]').each(function () {
		var $form = $(this);
		var update = function () {
			var filled = $form.find('#login').val().trim() !== '' && $form.find('#password').val() !== '';
			$form.find('[type="submit"]').prop('disabled', !filled);
		};
		$form.on('input', update);
		update();
	});

	$(document).on('change', 'input[data-auto-submit]', function () {
		this.form.submit();
	});

	$(document).on('click', '[data-copy]', function () {
		var $button = $(this);
		navigator.clipboard.writeText($button.data('copy')).then(function () {
			$button.text('Скопировано');
		});
	});
	$(document).on('focus', '[data-select-on-focus]', function () {
		this.select();
	});

	$(document).on('change', '[data-toggle-fields]', function () {
		$($(this).data('toggle-fields')).prop({ hidden: !this.checked, disabled: !this.checked }).find('input').first().trigger('focus');
	});

	$(document).on('click', '[data-generate-password]', function () {
		var letters = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
		var password = '';
		while (password.length < 12) {
			// Числа, на которых остаток от деления давал бы перекос, пропускаются.
			var number = crypto.getRandomValues(new Uint8Array(1))[0];
			if (number < 256 - 256 % letters.length) password += letters[number % letters.length];
		}
		$($(this).data('generate-password')).val(password).trigger('select');
	});

	$(document).on('submit', 'form[data-confirm]', function (event) {
		if (!window.confirm($(this).data('confirm'))) event.preventDefault();
	});

	var $autoRefresh = $('[data-auto-refresh]');
	if ($autoRefresh.length) {
		setTimeout(function () {
			window.location.reload();
		}, Number($autoRefresh.data('auto-refresh')) * 1000);
	}

	$(document).on('click', '[data-open-section]', function () {
		var body = document.querySelector($(this).data('open-section'));
		bootstrap.Collapse.getOrCreateInstance(body, { toggle: false }).show();
	});

	$('[data-bulk]').each(function () {
		var $form = $(this);
		var $items = $form.find('[data-bulk-item]');
		var $all = $form.find('[data-bulk-all]');
		var update = function () {
			var checked = $items.filter(':checked').length;
			$all.prop({ checked: checked > 0 && checked === $items.length, indeterminate: checked > 0 && checked < $items.length });
			$form.find('[data-bulk-count]').text(checked > 0 ? 'Выбрано: ' + checked : '');
			$form.find('[data-bulk-action]').prop('disabled', checked === 0);
		};
		$all.on('change', function () {
			$items.prop('checked', this.checked);
			update();
		});
		$items.on('change', update);
		update();
	});
});
