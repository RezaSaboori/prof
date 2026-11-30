/**
 * Job Actions Card module
 * Handles tab toggling between "Find Jobs" and "Take a Job",
 * and controls the number stepper.
 */
(function () {
    'use strict';

    function initJobActionsCard() {
        var card = document.getElementById('jobActionsCard');
        if (!card) return;

        var toggleBtns = card.querySelectorAll('.job-actions-toggle__btn');
        var findPanel = document.getElementById('findJobsPanel');
        var takePanel = document.getElementById('takeJobPanel');
        var stepperInput = document.getElementById('jobStepperInput');
        var stepperUp = document.getElementById('jobStepperUp');
        var stepperDown = document.getElementById('jobStepperDown');

        var findDesc = document.getElementById('findJobsDesc');
        var takeDesc = document.getElementById('takeJobDesc');

        var startBtn = document.getElementById('jobStartBtn');
        var stopBtns = card.querySelectorAll('[data-stop-job]');
        var linkInput = document.getElementById('takeJobLinkInput');
        var submitBtn = document.getElementById('takeJobSubmitBtn');
        var submitIcon = submitBtn ? submitBtn.innerHTML : '';
        var submittingCustom = false;
        var messageText = document.querySelector('#messageCard .message-card__text');
        var messageOk = document.getElementById('mentorMessageOk');
        var defaultMessage = messageText ? messageText.textContent : '';
        var currentRun = null;
        var seenError = null;
        var submitting = false;
        var stopping = false;
        var statusVersion = 0;
        var checking = false;
        var ready = false;
        var controls = [startBtn, stepperInput, stepperUp, stepperDown];
        function csrf() { return card.querySelector('[name=csrfmiddlewaretoken]').value; }
        function render(run, alertError) {
            if (!currentRun && run && run.mode === 'custom' && ['starting', 'running', 'unknown'].indexOf(run.status) !== -1) {
                var takeTab = card.querySelector('[data-mode="take"]');
                if (takeTab) takeTab.click();
            }
            currentRun = run;
            var status = run ? run.status : 'idle';
            var active = ['starting', 'running', 'unknown'].indexOf(status) !== -1;
            if (active && run.mode === 'custom' && run.input_url && linkInput) linkInput.value = run.input_url;
            controls.forEach(function (el) { if (el) el.disabled = active || submitting || stopping || !ready; });
            stopBtns.forEach(function (stopBtn) {
                stopBtn.hidden = status !== 'running' && status !== 'unknown';
                stopBtn.disabled = stopping;
                stopBtn.setAttribute('aria-busy', stopping ? 'true' : 'false');
            });
            if (linkInput) linkInput.disabled = active || submitting || stopping || !ready;
            if (submitBtn) {
                var customBusy = (submitting && submittingCustom) || (active && run.mode === 'custom');
                submitBtn.innerHTML = customBusy ? '<span class="job-action-spinner" aria-hidden="true"></span>' : submitIcon;
                submitBtn.setAttribute('aria-busy', customBusy ? 'true' : 'false');
                submitBtn.setAttribute('aria-label', customBusy ? 'Processing job link' : 'Submit job link');
                submitBtn.disabled = active || submitting || stopping || !ready || !linkInput.value.trim();
                updateSubmitButtonState();
            }
            if (startBtn) {
                startBtn.dataset.state = active || submitting ? 'loading' : 'idle';
                startBtn.setAttribute('aria-busy', active || submitting ? 'true' : 'false');
                if (active || submitting) {
                    startBtn.innerHTML = '<span class="job-action-spinner" aria-hidden="true"></span> ' + (status === 'running' ? 'Running…' : status === 'unknown' ? 'Checking…' : 'Starting…');
                } else { startBtn.textContent = ready ? 'Start' : 'Checking…'; }
            }
            var notice = run && !run.acknowledged && ['failed', 'completed'].indexOf(status) !== -1;
            if (messageText) messageText.textContent = active ? (run.message || 'We are seeking the proper jobs for you.') : notice ? run.message : defaultMessage;
            if (messageOk) messageOk.hidden = !notice;
            if (alertError && status === 'failed' && !run.acknowledged && seenError !== run.id) {
                seenError = run.id;
                if (document.visibilityState === 'visible') window.notify({ type: 'error', title: 'Job search stopped', body: run.message });
            }
        }
        async function checkStatus() {
            if (checking || submitting || stopping) return;
            checking = true;
            var version = statusVersion;
            try {
                var response = await fetch(card.dataset.statusUrl, { credentials: 'same-origin', cache: 'no-store' });
                if (!response.ok) throw new Error('Status unavailable');
                var data = await response.json();
                if (version !== statusVersion) return;
                ready = true;
                render(data.run, true);
            } catch (error) {
                // Preserve the last durable state during a temporary connectivity failure.
                if (messageText && !ready) messageText.textContent = 'We could not load your job search status. Please contact support.';
            } finally { checking = false; }
        }
        if (startBtn && stepperInput) {
            startBtn.addEventListener('click', async function () {
                if (startBtn.disabled || submitting) return;
                var maxJobs = Number(stepperInput.value);
                if (!stepperInput.value || !Number.isInteger(maxJobs) || maxJobs < 1 || maxJobs > 2147483647) {
                    window.notify({ type: 'warning', title: 'Check the job count', body: 'Choose a positive whole number of jobs.' });
                    return;
                }
                await submitJob(card.dataset.mentorUrl, { max_jobs: maxJobs }, false);
            });
        }
        async function submitJob(url, payload, isCustom) {
                submittingCustom = isCustom;
                statusVersion += 1;
                submitting = true;
                render(currentRun, false);
                var controller = new AbortController();
                var timeout = setTimeout(function () { controller.abort(); }, 55000);
                try {
                    var response = await fetch(url, {
                        method: 'POST', credentials: 'same-origin',
                        headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrf() },
                        body: JSON.stringify(payload), signal: controller.signal
                    });
                    var data = await response.json();
                    if (data.run && data.run.id) render(data.run, true);
                    if (!response.ok || !data.success) {
                        if (!data.run || !data.run.id) window.notify({ type: 'error', title: 'Unable to start job search', body: data.error || 'Please contact support.' });
                    }
                } catch (error) {
                    ready = false;
                    window.notify({ type: 'error', title: 'Start could not be confirmed', body: 'We are checking your request. Please contact support if this continues.' });
                } finally {
                    clearTimeout(timeout);
                    submitting = false;
                    render(currentRun, false);
                    checkStatus();
                }
        }
        stopBtns.forEach(function (stopBtn) { stopBtn.addEventListener('click', async function () {
            if (!currentRun || stopping) return;
            stopping = true;
            statusVersion += 1; // Ignore status responses begun before this stop.
            render(currentRun, false);
            try {
                var response = await fetch(card.dataset.stopUrl, {
                    method: 'POST', credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrf() },
                    body: JSON.stringify({ id: currentRun.id })
                });
                var data = await response.json();
                if (!response.ok || !data.success) throw new Error(data.error || 'Please try again.');
                render(data.run, false);
            } catch (error) {
                window.notify({ type: 'error', title: 'Unable to stop job search', body: 'We could not stop the request on this site. Please try again.' });
            } finally {
                stopping = false;
                render(currentRun, false);
                if (currentRun && currentRun.status === 'stopped') {
                    if (currentRun.mode === 'custom' && linkInput) linkInput.focus();
                    else if (startBtn) startBtn.focus();
                }
                checkStatus();
            }
        });
        });
        if (messageOk) messageOk.addEventListener('click', async function () {
            if (!currentRun || messageOk.disabled) return;
            messageOk.disabled = true;
            try {
                var response = await fetch(card.dataset.ackUrl, {
                    method: 'POST', credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrf() },
                    body: JSON.stringify({ id: currentRun.id })
                });
                if (!response.ok) throw new Error('Acknowledgement failed');
                await checkStatus();
            } catch (error) {
                window.notify({ type: 'error', body: 'We could not dismiss this message. Please try again.' });
            } finally { messageOk.disabled = false; }
        });
        render(null, false);
        checkStatus();
        setInterval(function () { if (document.visibilityState === 'visible') checkStatus(); }, 7000);
        document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') checkStatus(); });

        toggleBtns.forEach(function (btn) {
            btn.addEventListener('click', function () {
                var targetMode = btn.getAttribute('data-mode');

                toggleBtns.forEach(function (b) {
                    b.classList.remove('active');
                    b.setAttribute('aria-selected', 'false');
                });

                btn.classList.add('active');
                btn.setAttribute('aria-selected', 'true');

                if (targetMode === 'find') {
                    if (findPanel) findPanel.removeAttribute('hidden');
                    if (takePanel) takePanel.setAttribute('hidden', '');
                    if (findDesc) findDesc.removeAttribute('hidden');
                    if (takeDesc) takeDesc.setAttribute('hidden', '');
                } else {
                    if (findPanel) findPanel.setAttribute('hidden', '');
                    if (takePanel) takePanel.removeAttribute('hidden');
                    if (findDesc) findDesc.setAttribute('hidden', '');
                    if (takeDesc) takeDesc.removeAttribute('hidden');
                }
            });
        });

        if (stepperUp && stepperInput) {
            stepperUp.addEventListener('click', function () {
                var currentVal = parseInt(stepperInput.value, 10);
                if (isNaN(currentVal)) currentVal = 0;
                stepperInput.value = currentVal + 1;
                stepperInput.dispatchEvent(new Event('change'));
            });
        }

        if (stepperDown && stepperInput) {
            stepperDown.addEventListener('click', function () {
                var currentVal = parseInt(stepperInput.value, 10);
                if (isNaN(currentVal)) currentVal = 1;
                var min = parseInt(stepperInput.getAttribute('min'), 10);
                if (isNaN(min)) min = 1;
                if (currentVal > min) {
                    stepperInput.value = currentVal - 1;
                    stepperInput.dispatchEvent(new Event('change'));
                }
            });
        }

        function updateSubmitButtonState() {
            if (!submitBtn || !linkInput) return;
            var hasValue = linkInput.value.trim().length > 0;
            var active = currentRun && ['starting', 'running', 'unknown'].indexOf(currentRun.status) !== -1;
            submitBtn.disabled = !hasValue || active || submitting || stopping || !ready;
            if (hasValue) {
                submitBtn.classList.remove('glass');
                submitBtn.classList.add('blue-glass');
            } else {
                submitBtn.classList.remove('blue-glass');
                submitBtn.classList.add('glass');
            }
        }

        if (linkInput && submitBtn) {
            linkInput.addEventListener('input', updateSubmitButtonState);
            linkInput.addEventListener('change', updateSubmitButtonState);
            updateSubmitButtonState();
            submitBtn.addEventListener('click', async function () {
                if (submitBtn.disabled || submitting) return;
                if (!linkInput.checkValidity()) {
                    linkInput.reportValidity();
                    return;
                }
                await submitJob(card.dataset.customUrl, { input: linkInput.value.trim() }, true);
            });
            linkInput.addEventListener('keydown', function (event) {
                if (event.key === 'Enter') { event.preventDefault(); submitBtn.click(); }
            });
        }

        var settingsBtn = document.getElementById('jobActionsSettingsBtn');
        var prefModal = document.getElementById('search-preferences-modal');

        function openPrefModal() {
            if (prefModal) {
                prefModal.classList.add('active');
                document.body.style.overflow = 'hidden';
            }
        }

        function closePrefModal() {
            if (prefModal) {
                prefModal.classList.remove('active');
                document.body.style.overflow = '';
            }
        }

        if (settingsBtn && prefModal) {
            settingsBtn.addEventListener('click', function (e) {
                e.preventDefault();
                openPrefModal();
            });

            prefModal.querySelectorAll('[data-close-modal]').forEach(function (el) {
                el.addEventListener('click', function (e) {
                    e.preventDefault();
                    closePrefModal();
                });
            });

            document.addEventListener('keydown', function (e) {
                if (e.key === 'Escape' && prefModal.classList.contains('active')) {
                    closePrefModal();
                }
            });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initJobActionsCard);
    } else {
        initJobActionsCard();
    }
})();
