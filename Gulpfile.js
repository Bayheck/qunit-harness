var fs           = require('fs');
var path         = require('path');
var stream       = require('stream');
var gulp         = require('gulp');
var babel        = require('gulp-babel');
var eslint       = require('gulp-eslint-new');
var listBrowsers = require('testcafe-browser-tools').getInstallations;

gulp.task('clean', function () {
    return fs.promises.rm('lib', { recursive: true, force: true });
});

gulp.task('copy-vendor', gulp.series('clean', function copyVendor () {
    return gulp
        .src('vendor/**/*.*')
        .pipe(gulp.dest('lib/vendor'));
}));

gulp.task('lint', function () {
    return gulp
        .src([
            'src/**/*.js',
            'test/**/*.js',
            'Gulpfile.js',
            'eslint.config.js'
        ])
        .pipe(eslint())
        .pipe(eslint.format())
        .pipe(eslint.failAfterError());
});

// NOTE: With Gulp 5, an error in a stream in the middle of a .pipe() chain can be lost, so pipeline() is used
function buildScripts (done) {
    stream.pipeline(
        gulp.src(['src/**/*.js', '!src/**/*.mustache.js']),
        babel(),
        gulp.dest('lib'),
        done
    );
}

function copyTemplates () {
    return gulp
        .src(['src/**/*.mustache', 'src/**/*.mustache.js', '!src/templates/globals.mustache.js'])
        .pipe(gulp.dest('lib'));
}

// NOTE: The globals template runs in the browser, so the pinkie module is inlined in place of require('pinkie').
// Unlike the native Promise, pinkie runs 'then' callbacks in a timer task, and client tests depend on that timing.
function buildGlobalsTemplate () {
    var templatePath = 'src/templates/globals.mustache.js';
    var requireCall  = "require('pinkie')";
    var template     = fs.readFileSync(templatePath, 'utf8');
    var pinkie       = fs.readFileSync(require.resolve('pinkie'), 'utf8');

    if (template.split(requireCall).length !== 2)
        throw new Error(templatePath + ' must contain ' + requireCall + ' exactly once');

    if (/\{\{|\}\}/.test(pinkie))
        throw new Error('The pinkie module contains Mustache tags and cannot be inlined into the template');

    var pinkieModule = '(function (module) {\n' + pinkie + '\nreturn module.exports;\n})({ exports: {} })';

    return fs.promises.mkdir('lib/templates', { recursive: true })
        .then(function () {
            return fs.promises.writeFile('lib/templates/globals.mustache.js', template.replace(requireCall, function () {
                return pinkieModule;
            }));
        });
}

gulp.task('build', gulp.series(
    gulp.parallel('lint', 'copy-vendor'),
    gulp.parallel(buildScripts, copyTemplates, buildGlobalsTemplate)
));

gulp.task('test', gulp.series('build', function startTestServer (done) {
    require('./test/index');

    done();
}));

gulp.task('saucelabs', gulp.series('build', function runSaucelabsTests (done) {
    var BROWSERS = [
        {
            platform:    'Windows 10',
            browserName: 'microsoftedge'
        },
        {
            platform:    'Windows 10',
            browserName: 'chrome'
        },
        {
            platform:    'Windows 10',
            browserName: 'firefox'
        },
        {
            platform:    'macOS 13',
            browserName: 'safari',
            version:     '16'
        },
        {
            platform:    'iOS',
            browserName: 'Safari',
            version:     '15.2',
            deviceName:  'iPhone Simulator'
        }
    ];

    var sauceLabsSettings = {
        username:  process.env.SAUCELABS_USERNAME,
        accessKey: process.env.SAUCELABS_ACCESS_KEY,
        build:     process.env.TRAVIS_JOB_ID || 'build',
        tags:      [process.env.TRAVIS_BRANCH || 'master'],
        browsers:  BROWSERS,
        name:      'qunit-harness qunit tests',
        timeout:   60
    };

    var tests = ['/test1-test.js', '/test2-test/index-test.js', '/dir1/test3-test.js']
        .map(function (item) {
            return path.join(__dirname, '/test/tests/fixtures', item)
        });

    var afterCallbackCalled = false;

    var after = function () {
        afterCallbackCalled = true;
    };

    var server = require('./test/index');

    function testsDone (err) {
        server.close();

        if (!err && !afterCallbackCalled)
            err = 'after callback was not called';

        done(err);
    }

    server
        .saucelabs(sauceLabsSettings)
        .tests(tests)
        .after(after)
        .run()
        .then(testsDone)
        .catch(testsDone);
}));

gulp.task('cli', gulp.series('build', function runCliTests (done) {
    listBrowsers().then(function (browsers) {
        var targetBrowsers = [
            { browserInfo: browsers['chrome'], browserName: 'chrome' },
            { browserInfo: browsers['firefox'], browserName: 'firefox' }
        ];

        var cliSettings = { browsers: targetBrowsers, timeout: 60 };

        var tests = ['/test1-test.js', '/test2-test/index-test.js', '/dir1/test3-test.js']
            .map(function (item) {
                return path.join(__dirname, '/test/tests/fixtures', item)
            });

        var testsError = null;

        // NOTE: In the CLI mode, close() calls the 'after' callback and then exits the process,
        // so the task is completed in the callback. If the callback is not called, Gulp reports the task as not completed.
        var after = function () {
            done(testsError);
        };

        var server = require('./test/index');

        function testsDone (err) {
            testsError = err;
            server.close();
        }

        server
            .cli(cliSettings)
            .tests(tests)
            .after(after)
            .run()
            .then(testsDone)
            .catch(testsDone);
    });
}));
