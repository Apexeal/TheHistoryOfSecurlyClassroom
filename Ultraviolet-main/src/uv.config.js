/*global Ultraviolet*/
(function () {
	const base = new URL(".", self.location.href).pathname;
	self.__uv$config = {
		prefix: base + "service/",
		encodeUrl: Ultraviolet.codec.xor.encode,
		decodeUrl: Ultraviolet.codec.xor.decode,
		handler: base + "uv.handler.js",
		client: base + "uv.client.js",
		bundle: base + "uv.bundle.js",
		config: base + "uv.config.js",
		sw: base + "uv.sw.js",
	};
})();
